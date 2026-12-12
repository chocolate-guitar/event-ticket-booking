import type { Express } from 'express';
import { createApp } from '../../src/app.js';
import { buildApiRoutes } from '../../src/container.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';

/** Builds the app exactly as production does, but wired to the test database. */
export function createTestApp(prisma: PrismaClient): Express {
  return createApp({ isDatabaseUp: async () => true, apiRoutes: buildApiRoutes(prisma) });
}
