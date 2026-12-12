import type { Express } from 'express';
import { createApp } from '../../src/app.js';
import { buildApiRoutes } from '../../src/container.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import type { FakeClock } from './clock.js';

/** A fixed 32+ character secret used only by tests. */
export const TEST_JWT_SECRET = 'test-secret-test-secret-test-secret-0123456789';

export interface TestAppOptions {
  clock?: FakeClock;
}

/** Builds the app exactly as production does, but wired to the test database. */
export function createTestApp(prisma: PrismaClient, _options: TestAppOptions = {}): Express {
  return createApp({ isDatabaseUp: async () => true, apiRoutes: buildApiRoutes(prisma) });
}
