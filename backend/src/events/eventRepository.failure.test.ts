import { describe, expect, it } from 'vitest';
import type { PrismaClient } from '../generated/prisma/client.js';
import { EventCodeAlreadyExistsError } from './errors.js';
import { PrismaEventRepository, type NewEvent } from './eventRepository.js';

/** A Prisma stand-in whose event methods all fail with the given error. Only used to inject a failure. */
function prismaFailingWith(error: unknown): PrismaClient {
  const fail = () => Promise.reject(error);
  return { event: { create: fail, update: fail, delete: fail } } as unknown as PrismaClient;
}

const newEvent: NewEvent = {
  code: 'FAIL-1',
  name: 'Failing',
  venue: 'Nowhere',
  category: 'concert',
  startsAt: new Date('2030-02-01T19:00:00.000Z'),
  priceMinor: 1000,
  seatsAvailable: 1,
};

// Each method translates a few specific database errors into domain errors. Anything else, such as a
// lost connection, must come out unchanged so it is logged and answered as a 500, never disguised as
// "duplicate code" or "not found".
describe('PrismaEventRepository passes unexpected failures through', () => {
  const outage = new Error('connection terminated');
  const repository = new PrismaEventRepository(prismaFailingWith(outage));

  it('create rethrows an error that is not a duplicate code', async () => {
    const attempt = repository.create(newEvent);

    await expect(attempt).rejects.toBe(outage);
    await expect(attempt).rejects.not.toBeInstanceOf(EventCodeAlreadyExistsError);
  });

  it('update rethrows an error that is neither "not found" nor a duplicate code', async () => {
    await expect(repository.update('any-id', { name: 'x', code: 'X' })).rejects.toBe(outage);
  });

  it('delete rethrows an error that is neither "not found" nor a booking conflict', async () => {
    await expect(repository.delete('any-id')).rejects.toBe(outage);
  });

  it('addSeats rethrows an error that is neither "not found" nor the seat ceiling', async () => {
    await expect(repository.addSeats('any-id', 1)).rejects.toBe(outage);
  });
});
