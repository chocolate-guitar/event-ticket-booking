import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestPrisma, resetDatabase } from '../../test/helpers/db.js';
import { EventCodeAlreadyExistsError } from './errors.js';
import { PrismaEventRepository, type NewEvent } from './eventRepository.js';

const prisma = createTestPrisma();
const repository = new PrismaEventRepository(prisma);

const newEvent: NewEvent = {
  code: 'RACE-1',
  name: 'Race',
  venue: 'Track',
  category: 'sports',
  startsAt: new Date('2030-02-01T19:00:00.000Z'),
  priceMinor: 1000,
  seatsAvailable: 10,
};

beforeEach(async () => {
  await resetDatabase(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('PrismaEventRepository.create', () => {
  // Calling the repository directly (no HTTP in between) makes the attempts truly overlap, which is
  // what exposes a check-then-insert implementation: every attempt would pass its check.
  it('turns every losing simultaneous insert into EventCodeAlreadyExistsError, never a raw database error', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () => repository.create(newEvent)),
    );

    const rejected = results.filter((result) => result.status === 'rejected');
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(rejected).toHaveLength(7);
    for (const result of rejected) {
      expect(result.reason).toBeInstanceOf(EventCodeAlreadyExistsError);
    }
    expect(await prisma.event.count()).toBe(1);
  });
});
