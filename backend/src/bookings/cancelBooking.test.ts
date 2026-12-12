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

let owner: LoggedInUser;

beforeEach(async () => {
  await resetDatabase(prisma);
  clock.set(now);
  owner = await createUserAndLogin(app, prisma, 'USER', 'owner@example.com');
});

afterAll(async () => {
  await prisma.$disconnect();
});

function cancel(bookingId: string, authorization?: string) {
  const call = request(app).post(`/api/bookings/${bookingId}/cancel`);
  return authorization === undefined ? call : call.set('Authorization', authorization);
}

/** A confirmed booking of `tickets` seats on an event that starts `startsInMs` after the clock. */
async function bookedEvent({ tickets = 2, seatsAvailable = 8, startsInMs = 60_000 } = {}) {
  const event = await createEventRow(prisma, {
    seatsAvailable,
    startsAt: new Date(now.getTime() + startsInMs),
  });
  const booking = await createBookingRow(prisma, owner.id, event.id, { tickets });
  return { event, booking };
}

/** Every failed cancel must leave the booking and the seats exactly as they were (CLAUDE.md rule 3). */
async function expectUntouched(
  booking: { id: string; status: string },
  event: { id: string; seatsAvailable: number },
) {
  const bookingAfter = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
  const eventAfter = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
  expect(bookingAfter.status).toBe(booking.status);
  expect(eventAfter.seatsAvailable).toBe(event.seatsAvailable);
}

describe('POST /api/bookings/:id/cancel: authentication', () => {
  it('answers 401 without a token, and changes nothing', async () => {
    const { event, booking } = await bookedEvent();

    const response = await cancel(booking.id);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
    await expectUntouched(booking, event);
  });
});

describe('POST /api/bookings/:id/cancel: unknown booking', () => {
  it('answers 404 BOOKING_NOT_FOUND for an id no booking has, and changes nothing', async () => {
    const { event, booking } = await bookedEvent();

    const response = await cancel('00000000-0000-4000-8000-000000000000', owner.authorization);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('BOOKING_NOT_FOUND');
    await expectUntouched(booking, event);
  });

  it('answers the same 404 for an id that is not a UUID, not a 500 from the database', async () => {
    const { event, booking } = await bookedEvent();

    const response = await cancel('not-a-uuid', owner.authorization);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('BOOKING_NOT_FOUND');
    await expectUntouched(booking, event);
  });
});

describe('POST /api/bookings/:id/cancel: success', () => {
  it('answers 200 with the booking marked CANCELLED, and stores the status', async () => {
    const { event, booking } = await bookedEvent({ tickets: 2 });

    const response = await cancel(booking.id, owner.authorization);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      id: booking.id,
      userId: owner.id,
      eventId: event.id,
      tickets: 2,
      price: 10,
      totalPrice: 20,
      status: 'CANCELLED',
      bookedAt: booking.createdAt.toISOString(),
    });
    const row = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(row.status).toBe('CANCELLED');
  });

  it("gives the booking's tickets back to the seats available", async () => {
    const { event, booking } = await bookedEvent({ tickets: 3, seatsAvailable: 7 });

    const response = await cancel(booking.id, owner.authorization);

    expect(response.status).toBe(200);
    const after = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(after.seatsAvailable).toBe(10);
  });
});

describe('POST /api/bookings/:id/cancel: ownership', () => {
  it('answers 403 when the booking belongs to someone else, and changes nothing', async () => {
    const { event, booking } = await bookedEvent();
    const stranger = await createUserAndLogin(app, prisma, 'USER', 'stranger@example.com');

    const response = await cancel(booking.id, stranger.authorization);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
    await expectUntouched(booking, event);
  });
});

describe('POST /api/bookings/:id/cancel: already cancelled', () => {
  it('answers 409 BOOKING_ALREADY_CANCELLED and does not give the seats back twice', async () => {
    const { event, booking } = await bookedEvent();
    await cancel(booking.id, owner.authorization);
    const seatsAfterFirst = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });

    const response = await cancel(booking.id, owner.authorization);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('BOOKING_ALREADY_CANCELLED');
    await expectUntouched({ id: booking.id, status: 'CANCELLED' }, seatsAfterFirst);
  });
});

describe('POST /api/bookings/:id/cancel: event started', () => {
  it('answers 422 CANCELLATION_CLOSED once the event has started, and changes nothing', async () => {
    const { event, booking } = await bookedEvent({ startsInMs: -60_000 });

    const response = await cancel(booking.id, owner.authorization);

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('CANCELLATION_CLOSED');
    await expectUntouched(booking, event);
  });
});

describe('POST /api/bookings/:id/cancel: check order (decision 9)', () => {
  it('answers 409, not 422, for an already cancelled booking of an event that has started', async () => {
    const { event, booking } = await bookedEvent({ startsInMs: -60_000 });
    await prisma.booking.update({ where: { id: booking.id }, data: { status: 'CANCELLED' } });

    const response = await cancel(booking.id, owner.authorization);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('BOOKING_ALREADY_CANCELLED');
    await expectUntouched({ id: booking.id, status: 'CANCELLED' }, event);
  });

  it("answers 403, not 422, for someone else's booking of an event that has started", async () => {
    const { event, booking } = await bookedEvent({ startsInMs: -60_000 });
    const stranger = await createUserAndLogin(app, prisma, 'USER', 'stranger@example.com');

    const response = await cancel(booking.id, stranger.authorization);

    expect(response.status).toBe(403);
    await expectUntouched(booking, event);
  });
});

describe('POST /api/bookings/:id/cancel: the start boundary (decision 1c)', () => {
  const startsAt = new Date('2030-02-01T19:00:00.000Z');

  /**
   * Sets the clock, then logs a user in, so the token is issued at the time under test: a token from
   * the usual start of a test would have expired by the time the clock reaches the event.
   */
  async function bookingAt(clockTime: Date) {
    const event = await createEventRow(prisma, { seatsAvailable: 8, startsAt });
    clock.set(clockTime);
    const user = await createUserAndLogin(app, prisma, 'USER', 'boundary@example.com');
    const booking = await createBookingRow(prisma, user.id, event.id, { tickets: 2 });
    return { event, booking, authorization: user.authorization };
  }

  it('cancels one millisecond before the event starts', async () => {
    const { event, booking, authorization } = await bookingAt(new Date(startsAt.getTime() - 1));

    const response = await cancel(booking.id, authorization);

    expect(response.status).toBe(200);
    const after = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(after.seatsAvailable).toBe(10);
  });

  it('refuses at the exact instant the event starts', async () => {
    const { event, booking, authorization } = await bookingAt(startsAt);

    const response = await cancel(booking.id, authorization);

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('CANCELLATION_CLOSED');
    await expectUntouched(booking, event);
  });

  it('refuses one millisecond after the event starts', async () => {
    const { event, booking, authorization } = await bookingAt(new Date(startsAt.getTime() + 1));

    const response = await cancel(booking.id, authorization);

    expect(response.status).toBe(422);
    await expectUntouched(booking, event);
  });
});

describe('POST /api/bookings/:id/cancel: seats above the admin ceiling (decision 24)', () => {
  it('still succeeds when the seats coming back take the event above 1,000,000', async () => {
    const { event, booking } = await bookedEvent({ tickets: 5, seatsAvailable: 1_000_000 });

    const response = await cancel(booking.id, owner.authorization);

    expect(response.status).toBe(200);
    const after = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(after.seatsAvailable).toBe(1_000_005);
  });
});
