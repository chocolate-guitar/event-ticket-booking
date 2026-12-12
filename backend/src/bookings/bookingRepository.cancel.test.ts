import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createBookingRow } from '../../test/helpers/bookings.js';
import { createTestPrisma, resetDatabase } from '../../test/helpers/db.js';
import { createEventRow } from '../../test/helpers/events.js';
import { holdBookingLock, waitForBlockedSessions } from '../../test/helpers/rowLock.js';
import { PrismaBookingRepository } from './bookingRepository.js';
import { BookingAlreadyCancelledError, CancellationClosedError } from './errors.js';

const prisma = createTestPrisma();
const repository = new PrismaBookingRepository(prisma);
const now = new Date('2030-01-01T10:00:00.000Z');
const startsAt = new Date('2030-02-01T19:00:00.000Z');

beforeEach(async () => {
  await resetDatabase(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function createUser() {
  return prisma.user.create({
    data: { name: 'Repo user', email: 'repo@example.com', passwordHash: 'not-a-real-hash' },
  });
}

// These call the repository directly, so the service's own checks are not in front. They prove the
// repository's single conditional update is what guards each rule (decisions 9 and 24).
describe('PrismaBookingRepository.cancel', () => {
  it('refuses a booking that is already cancelled, and does not return its seats again', async () => {
    const user = await createUser();
    const event = await createEventRow(prisma, { seatsAvailable: 8, startsAt });
    const booking = await createBookingRow(prisma, user.id, event.id, {
      tickets: 2,
      status: 'CANCELLED',
    });

    await expect(repository.cancel(booking.id, now)).rejects.toBeInstanceOf(
      BookingAlreadyCancelledError,
    );

    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable).toBe(
      8,
    );
  });

  it('refuses a cancel made at the instant the event starts, with no service check in front', async () => {
    const user = await createUser();
    const event = await createEventRow(prisma, { seatsAvailable: 8, startsAt });
    const booking = await createBookingRow(prisma, user.id, event.id, { tickets: 2 });

    await expect(repository.cancel(booking.id, startsAt)).rejects.toBeInstanceOf(
      CancellationClosedError,
    );

    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable).toBe(
      8,
    );
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe(
      'CONFIRMED',
    );
  });

  // No service in front, so both calls really reach the repository at once. Only the conditional
  // UPDATE can stop the second one from adding the seats again (decision 9).
  it('lets one of two simultaneous cancels win, rejects the other, and returns the seats once', async () => {
    const user = await createUser();
    const event = await createEventRow(prisma, { seatsAvailable: 8, startsAt });
    const booking = await createBookingRow(prisma, user.id, event.id, { tickets: 2 });

    // Hold the row lock so both calls are at the update at the same moment (see rowLock.ts).
    const lock = await holdBookingLock(prisma, booking.id);
    const racing = Promise.allSettled([
      repository.cancel(booking.id, now),
      repository.cancel(booking.id, now),
    ]);
    await waitForBlockedSessions(prisma, 2);
    await lock.release();
    const results = await racing;

    const rejected = results.filter((result) => result.status === 'rejected');
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]?.reason).toBeInstanceOf(BookingAlreadyCancelledError);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable).toBe(
      10,
    );
  });
});
