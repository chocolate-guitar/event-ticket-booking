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

describe('GET /api/bookings/me: pagination', () => {
  async function fiveBookings() {
    const event = await createEventRow(prisma);
    const ids: string[] = [];
    // Oldest first, so ids[4] is the newest and the list order is ids[4], ids[3], ... ids[0].
    for (let day = 1; day <= 5; day += 1) {
      const row = await createBookingRow(prisma, me.id, event.id, {
        createdAt: new Date(`2029-12-0${day}T09:00:00.000Z`),
      });
      ids.push(row.id);
    }
    return ids;
  }

  it("returns the requested page, with the total of all the caller's bookings", async () => {
    const ids = await fiveBookings();

    const response = await myBookings('?page=2&limit=2');

    expect(response.status).toBe(200);
    expect(response.body.data.map((item: { id: string }) => item.id)).toEqual([ids[2], ids[1]]);
    expect(response.body).toMatchObject({ total: 5, page: 2, limit: 2 });
  });

  it('returns an empty page, with the real total, beyond the last page', async () => {
    await fiveBookings();

    const response = await myBookings('?page=4&limit=2');

    expect(response.body).toMatchObject({ data: [], total: 5, page: 4, limit: 2 });
  });
});

describe('GET /api/bookings/me: invalid pagination', () => {
  it.each(['?page=0', '?page=-1', '?page=abc', '?page=1.5', '?limit=0', '?limit=101', '?limit=x'])(
    'answers 400 for %s',
    async (query) => {
      const response = await myBookings(query);

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    },
  );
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

describe('GET /api/bookings/me: canCancel', () => {
  it('is true for a confirmed booking of an event that has not started', async () => {
    const event = await createEventRow(prisma, { startsAt: new Date(now.getTime() + 3_600_000) });
    await createBookingRow(prisma, me.id, event.id);

    const response = await myBookings();

    expect(response.body.data[0].canCancel).toBe(true);
  });

  it('is false for a cancelled booking, even when the event has not started', async () => {
    const event = await createEventRow(prisma, { startsAt: new Date(now.getTime() + 3_600_000) });
    await createBookingRow(prisma, me.id, event.id, { status: 'CANCELLED' });

    const response = await myBookings();

    expect(response.body.data[0].canCancel).toBe(false);
  });

  // The same boundary as cancelling itself (decision 1c): started means startsAt <= now.
  it.each([
    ['one millisecond before the event starts', 1, true],
    ['the instant the event starts', 0, false],
    ['one millisecond after the event starts', -1, false],
  ])('is %s: canCancel %s', async (_label, startsInMs, expected) => {
    const event = await createEventRow(prisma, { startsAt: new Date(now.getTime() + startsInMs) });
    await createBookingRow(prisma, me.id, event.id);

    const response = await myBookings();

    expect(response.body.data[0].canCancel).toBe(expected);
  });
});
