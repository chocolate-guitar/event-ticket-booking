import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../../test/helpers/app.js';
import { createUserAndLogin, type LoggedInUser } from '../../test/helpers/auth.js';
import { FakeClock } from '../../test/helpers/clock.js';
import { createTestPrisma, resetDatabase } from '../../test/helpers/db.js';
import { createEventRow } from '../../test/helpers/events.js';
import { SeatsLimitExceededError } from './errors.js';
import { PrismaEventRepository } from './eventRepository.js';

const prisma = createTestPrisma();
const repository = new PrismaEventRepository(prisma);
const now = new Date('2030-01-01T10:00:00.000Z');
const clock = new FakeClock(now);
const app = createTestApp(prisma, { clock });

let admin: LoggedInUser;
let user: LoggedInUser;

beforeEach(async () => {
  await resetDatabase(prisma);
  clock.set(now);
  admin = await createUserAndLogin(app, prisma, 'ADMIN');
  user = await createUserAndLogin(app, prisma, 'USER');
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function seatsOf(eventId: string): Promise<number> {
  return (await prisma.event.findUniqueOrThrow({ where: { id: eventId } })).seatsAvailable;
}

describe('add-seats running at the same time as bookings', () => {
  it('loses no update: 10 bookings of 1 ticket and 10 adds of 1 seat together leave the seats where they started', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 10 });
    const bookings = Array.from({ length: 10 }, () =>
      request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', user.authorization)
        .send({ tickets: 1 }),
    );
    const additions = Array.from({ length: 10 }, () =>
      request(app)
        .post(`/api/events/${event.id}/add-seats`)
        .set('Authorization', admin.authorization)
        .send({ seats: 1 }),
    );

    const responses = await Promise.all([...bookings, ...additions]);

    expect(responses.slice(0, 10).map((response) => response.status)).toEqual(Array(10).fill(201));
    expect(responses.slice(10).map((response) => response.status)).toEqual(Array(10).fill(200));
    expect(await seatsOf(event.id)).toBe(10);
    expect(await prisma.booking.count()).toBe(10);
  });
});

describe('PrismaEventRepository.addSeats under simultaneous calls', () => {
  it('counts every one of 20 simultaneous adds of 1 seat', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 0 });

    await Promise.all(Array.from({ length: 20 }, () => repository.addSeats(event.id, 1)));

    expect(await seatsOf(event.id)).toBe(20);
  });

  it('never crosses 1,000,000: of 10 simultaneous adds of 1 seat with 5 left, exactly 5 succeed', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 999_995 });

    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => repository.addSeats(event.id, 1)),
    );

    const rejected = results.filter((result) => result.status === 'rejected');
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(5);
    expect(rejected).toHaveLength(5);
    expect(rejected.every((result) => result.reason instanceof SeatsLimitExceededError)).toBe(true);
    expect(await seatsOf(event.id)).toBe(1_000_000);
  });
});
