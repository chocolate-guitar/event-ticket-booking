import type { Express } from 'express';
import { createApp } from '../../src/app.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';

/** Builds the app exactly as production does, but wired to the test database. */
export function createTestApp(_prisma: PrismaClient): Express {
  return createApp({ isDatabaseUp: async () => true });
}
