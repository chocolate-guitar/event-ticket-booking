import { describe, expect, it } from 'vitest';
import type { PrismaClient } from '../generated/prisma/client.js';
import { PrismaBookingRepository } from './bookingRepository.js';
import { NotEnoughSeatsError } from './errors.js';

/** A Prisma stand-in whose transaction runs the callback on a client whose event update fails. */
function prismaFailingWith(error: unknown): PrismaClient {
  const tx = { event: { update: () => Promise.reject(error) } };
  return { $transaction: (callback: (client: unknown) => unknown) => callback(tx) } as PrismaClient;
}

// The repository turns one specific database refusal into a domain error. Anything else, such as a
// lost connection, must come out unchanged so it is logged and answered as a 500, never disguised
// as "not enough seats".
describe('PrismaBookingRepository passes unexpected failures through', () => {
  it('book rethrows an error that is not "no row matched"', async () => {
    const outage = new Error('connection terminated');
    const repository = new PrismaBookingRepository(prismaFailingWith(outage));

    const attempt = repository.book({
      userId: 'u',
      eventId: 'e',
      tickets: 1,
      bookedAt: new Date('2030-01-01T10:00:00.000Z'),
    });

    await expect(attempt).rejects.toBe(outage);
    await expect(attempt).rejects.not.toBeInstanceOf(NotEnoughSeatsError);
  });
});
