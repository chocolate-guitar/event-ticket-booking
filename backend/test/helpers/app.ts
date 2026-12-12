import type { Express } from 'express';
import { createApp } from '../../src/app.js';
import { loadConfig, type RateLimitConfig } from '../../src/config.js';
import { buildApiRoutes } from '../../src/container.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { systemClock, type Clock } from '../../src/shared/clock.js';

/** A fixed 32+ character secret used only by tests. */
export const TEST_JWT_SECRET = 'test-secret-test-secret-test-secret-0123456789';

export interface TestAppOptions {
  clock?: Clock;
  /** Turns the auth rate limit on. Tests leave it off, so they are never throttled (decision 12). */
  authRateLimit?: RateLimitConfig;
}

/** Builds the app exactly as production does, but wired to the test database. */
export function createTestApp(
  prisma: PrismaClient,
  { clock = systemClock, authRateLimit }: TestAppOptions = {},
): Express {
  const config = loadConfig({ JWT_SECRET: TEST_JWT_SECRET, NODE_ENV: 'test' });
  return createApp({
    isDatabaseUp: async () => true,
    apiRoutes: buildApiRoutes({ prisma, config, clock }),
    ...(authRateLimit === undefined ? {} : { authRateLimit }),
  });
}
