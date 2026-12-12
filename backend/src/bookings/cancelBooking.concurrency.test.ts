import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../../test/helpers/app.js';
import { createUserAndLogin, type LoggedInUser } from '../../test/helpers/auth.js';
import { createBookingRow } from '../../test/helpers/bookings.js';
import { FakeClock } from '../../test/helpers/clock.js';
import { createTestPrisma, resetDatabase } from '../../test/helpers/db.js';
import { createEventRow } from '../../test/helpers/events.js';
import { holdBookingLock, waitForBlockedSessions } from '../../test/helpers/rowLock.js';

const prisma = createTestPrisma();
const now = new Date('2030-01-01T10:00:00.000Z');
const clock = new FakeClock(now);
const app = createTestApp(prisma, { clock });

let owner: LoggedInUser;

beforeEach(async () => {
  await resetDatabase(prisma);
  clock.set(now);
  owner = await createUserAndLogin(app, prisma, 'USER');
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('POST /api/bookings/:id/cancel: simultaneous cancels (decision 9)', () => {
  it('lets one of two simultaneous cancels win, answers the other 409, and returns the seats once', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 8 });
    const booking = await createBookingRow(prisma, owner.id, event.id, { tickets: 2 });

    // Hold the booking's row lock so both requests pass the service's reads and then meet at the
    // update, instead of hoping they overlap. Only the conditional update can tell them apart.
    const lock = await holdBookingLock(prisma, booking.id);
    const racing = Promise.all(
      [1, 2].map(() =>
        request(app)
          .post(`/api/bookings/${booking.id}/cancel`)
          .set('Authorization', owner.authorization),
      ),
    );
    await waitForBlockedSessions(prisma, 2);
    await lock.release();
    const responses = await racing;

    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(responses.find((response) => response.status === 409)?.body.error.code).toBe(
      'BOOKING_ALREADY_CANCELLED',
    );
    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable).toBe(
      10,
    );
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe(
      'CANCELLED',
    );
  });
});
