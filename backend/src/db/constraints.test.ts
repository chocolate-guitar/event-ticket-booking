import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestPrisma, resetDatabase } from '../../test/helpers/db.js';

// These tests write rows with raw SQL on purpose: they skip the services, so only the database's own
// CHECK constraints can say no. The services are the first line of defence, these are the last.
const prisma = createTestPrisma();

beforeEach(async () => {
  await resetDatabase(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function countEvents(): Promise<number> {
  const [row] = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM events`;
  return row?.n ?? 0;
}

function insertEvent(code: string, seatsAvailable: number) {
  return prisma.$executeRaw`
    INSERT INTO events (id, code, name, venue, category, starts_at, price_minor, seats_available)
    VALUES (gen_random_uuid(), ${code}, 'Raw event', 'Raw hall', 'concert',
            '2030-01-01T10:00:00Z', 1000, ${seatsAvailable})`;
}

describe('events table CHECK constraints', () => {
  it('refuses a negative seats_available and stores no row', async () => {
    await expect(insertEvent('RAW-NEG', -1)).rejects.toThrow(/events_seats_available_non_negative/);

    expect(await countEvents()).toBe(0);
  });

  it('still allows exactly 0 seats, because a sold-out event is valid', async () => {
    await insertEvent('RAW-ZERO', 0);

    expect(await countEvents()).toBe(1);
  });
});
