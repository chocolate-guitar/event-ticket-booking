import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../../test/helpers/app.js';
import { createUserAndLogin, type LoggedInUser } from '../../test/helpers/auth.js';
import { createBookingRow } from '../../test/helpers/bookings.js';
import { FakeClock } from '../../test/helpers/clock.js';
import { createTestPrisma, resetDatabase } from '../../test/helpers/db.js';
import { createEventRow } from '../../test/helpers/events.js';

const prisma = createTestPrisma();
const now = new Date('2030-01-01T10:00:00.000Z');
const clock = new FakeClock(now);
const app = createTestApp(prisma, { clock });

let me: LoggedInUser;
let someoneElse: LoggedInUser;

beforeEach(async () => {
  await resetDatabase(prisma);
  clock.set(now);
  me = await createUserAndLogin(app, prisma, 'USER', 'me@example.com');
  someoneElse = await createUserAndLogin(app, prisma, 'USER', 'else@example.com');
});

afterAll(async () => {
  await prisma.$disconnect();
});

function myBookings(query = '', authorization: string | null = me.authorization) {
  const call = request(app).get(`/api/bookings/me${query}`);
  return authorization === null ? call : call.set('Authorization', authorization);
}

describe('GET /api/bookings/me: authentication', () => {
  it('answers 401 without a token', async () => {
    const response = await myBookings('', null);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });
});

describe('GET /api/bookings/me: whose bookings', () => {
  it("lists the caller's bookings and no one else's, in the paginated list shape", async () => {
    const event = await createEventRow(prisma);
    const mine = await createBookingRow(prisma, me.id, event.id);
    await createBookingRow(prisma, someoneElse.id, event.id);

    const response = await myBookings();

    expect(response.status).toBe(200);
    expect(response.body.data.map((item: { id: string }) => item.id)).toEqual([mine.id]);
    expect(response.body).toMatchObject({ total: 1, page: 1, limit: 10 });
  });
});

describe('GET /api/bookings/me: order', () => {
  it('lists the newest booking first', async () => {
    const event = await createEventRow(prisma);
    // Inserted oldest first, so the database's own row order cannot produce the expected answer.
    const oldest = await createBookingRow(prisma, me.id, event.id, {
      createdAt: new Date('2029-12-01T09:00:00.000Z'),
    });
    const middle = await createBookingRow(prisma, me.id, event.id, {
      createdAt: new Date('2029-12-15T09:00:00.000Z'),
    });
    const newest = await createBookingRow(prisma, me.id, event.id, {
      createdAt: new Date('2029-12-30T09:00:00.000Z'),
    });

    const response = await myBookings();

    expect(response.body.data.map((item: { id: string }) => item.id)).toEqual([
      newest.id,
      middle.id,
      oldest.id,
    ]);
  });
});

describe('GET /api/bookings/me: cancelled bookings', () => {
  it('includes cancelled bookings, marked CANCELLED', async () => {
    const event = await createEventRow(prisma);
    const cancelled = await createBookingRow(prisma, me.id, event.id, { status: 'CANCELLED' });

    const response = await myBookings();

    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0]).toMatchObject({ id: cancelled.id, status: 'CANCELLED' });
    expect(response.body.total).toBe(1);
  });
});

describe('GET /api/bookings/me: what each item carries', () => {
  it("has the booking, decimal price and total, and the event's id, code, name, venue and start", async () => {
    const startsAt = new Date('2030-03-05T18:30:00.000Z');
    const event = await createEventRow(prisma, {
      code: 'JAZZ-9',
      name: 'Jazz Night',
      venue: 'Blue Hall',
      startsAt,
    });
    const booking = await createBookingRow(prisma, me.id, event.id, {
      tickets: 3,
      priceMinor: 1999,
    });

    const response = await myBookings();

    expect(response.body.data[0]).toMatchObject({
      id: booking.id,
      tickets: 3,
      price: 19.99,
      totalPrice: 59.97,
      status: 'CONFIRMED',
      bookedAt: booking.createdAt.toISOString(),
      event: {
        id: event.id,
        code: 'JAZZ-9',
        name: 'Jazz Night',
        venue: 'Blue Hall',
        startsAt: startsAt.toISOString(),
      },
    });
  });
});
