import type { PrismaClient } from '../generated/prisma/client.js';

/** Answers "can we reach the database?". Injected into the app so tests can fake an outage. */
export type DatabaseProbe = () => Promise<boolean>;

export function createDatabaseProbe(prisma: PrismaClient): DatabaseProbe {
  return async () => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  };
}
