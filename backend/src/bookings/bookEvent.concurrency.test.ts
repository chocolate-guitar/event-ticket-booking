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

let user: LoggedInUser;

beforeEach(async () => {
  await resetDatabase(prisma);
  clock.set(now);
  user = await createUserAndLogin(app, prisma, 'USER');
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('POST /api/events/:id/book: simultaneous bookings (decision 8)', () => {
  it('sells exactly 5 seats to 20 simultaneous bookings of 1 ticket: 5 are 201, 15 are 422, seats end at 0', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 5 });

    const responses = await Promise.all(
      Array.from({ length: 20 }, () =>
        request(app)
          .post(`/api/events/${event.id}/book`)
          .set('Authorization', user.authorization)
          .send({ tickets: 1 }),
      ),
    );

    const statuses = responses.map((response) => response.status);
    expect(statuses.filter((status) => status === 201)).toHaveLength(5);
    expect(statuses.filter((status) => status === 422)).toHaveLength(15);
    expect(
      responses
        .filter((response) => response.status === 422)
        .every((response) => response.body.error.code === 'NOT_ENOUGH_SEATS'),
    ).toBe(true);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable).toBe(
      0,
    );
    expect(await prisma.booking.count()).toBe(5);
  });
});
