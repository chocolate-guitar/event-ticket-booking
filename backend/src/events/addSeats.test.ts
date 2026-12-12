import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../../test/helpers/app.js';
import { createUserAndLogin, type LoggedInUser } from '../../test/helpers/auth.js';
import { FakeClock } from '../../test/helpers/clock.js';
import { createTestPrisma, resetDatabase } from '../../test/helpers/db.js';
import { createEventRow } from '../../test/helpers/events.js';

const prisma = createTestPrisma();
const now = new Date('2030-01-01T10:00:00.000Z');
const clock = new FakeClock(now);
const app = createTestApp(prisma, { clock });

let admin: LoggedInUser;

beforeEach(async () => {
  await resetDatabase(prisma);
  clock.set(now);
  admin = await createUserAndLogin(app, prisma, 'ADMIN');
});

afterAll(async () => {
  await prisma.$disconnect();
});

function addSeats(eventId: string, body: unknown, authorization = admin.authorization) {
  return request(app)
    .post(`/api/events/${eventId}/add-seats`)
    .set('Authorization', authorization)
    .send(body as object);
}

async function seatsOf(eventId: string): Promise<number> {
  return (await prisma.event.findUniqueOrThrow({ where: { id: eventId } })).seatsAvailable;
}

describe('POST /api/events/:id/add-seats: success', () => {
  it('answers 200 with the event, now with the extra seats', async () => {
    const event = await createEventRow(prisma, {
      code: 'ADD-1',
      priceMinor: 1999,
      seatsAvailable: 10,
    });

    const response = await addSeats(event.id, { seats: 5 });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id: event.id,
      code: 'ADD-1',
      price: 19.99,
      seatsAvailable: 15,
    });
  });

  it('stores the new seat count', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 10 });

    await addSeats(event.id, { seats: 5 });

    expect(await seatsOf(event.id)).toBe(15);
  });

  it('can bring a sold-out event back to life', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 0 });

    const response = await addSeats(event.id, { seats: 1 });

    expect(response.status).toBe(200);
    expect(await seatsOf(event.id)).toBe(1);
  });
});

describe('POST /api/events/:id/add-seats: authorisation', () => {
  it('answers 403 for a logged-in USER, and changes nothing', async () => {
    const user = await createUserAndLogin(app, prisma, 'USER');
    const event = await createEventRow(prisma, { seatsAvailable: 10 });

    const response = await addSeats(event.id, { seats: 5 }, user.authorization);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
    expect(await seatsOf(event.id)).toBe(10);
  });
});
