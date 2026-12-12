import { expect, vi } from 'vitest';
import type { PrismaClient } from '../../src/generated/prisma/client.js';

/**
 * Holds a row lock on one booking until `release()` is called, so a test can make two requests meet
 * at the same row for certain. Without it, whether two "simultaneous" requests really overlap depends
 * on connection warm-up and scheduling, and a read-then-write bug can slip through unnoticed.
 * Plain reads are not blocked by this lock; only writes to the row wait for it.
 */
export async function holdBookingLock(
  prisma: PrismaClient,
  bookingId: string,
): Promise<{ release: () => Promise<void> }> {
  let release!: () => void;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  let locked!: () => void;
  const lockTaken = new Promise<void>((resolve) => {
    locked = resolve;
  });
  const finished = prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${bookingId}::uuid FOR UPDATE`;
      locked();
      await released;
    },
    { timeout: 30_000 },
  );
  await lockTaken;
  return { release: () => (release(), finished) };
}

/**
 * Waits until at least `count` database sessions are blocked on a lock. This waits for a state, not
 * for a length of time, so it is as fast as the database is; the timeout only bounds a hung test.
 */
export async function waitForBlockedSessions(prisma: PrismaClient, count: number): Promise<void> {
  await vi.waitFor(
    async () => {
      const [row] = await prisma.$queryRaw<{ blocked: bigint }[]>`
        SELECT count(*) AS blocked FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      expect(Number(row?.blocked)).toBeGreaterThanOrEqual(count);
    },
    { timeout: 20_000, interval: 5 },
  );
}
