import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createBookingRow } from '../../test/helpers/bookings.js';
import { createTestPrisma, resetDatabase } from '../../test/helpers/db.js';
import { createEventRow } from '../../test/helpers/events.js';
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
});
