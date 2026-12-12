import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../../test/helpers/app.js';
import { createTestPrisma, resetDatabase } from '../../test/helpers/db.js';

const prisma = createTestPrisma();
// A small budget inside a long window, so the test never depends on how fast the machine is.
const LIMIT = { windowMs: 60_000, max: 3 };

beforeEach(async () => {
  await resetDatabase(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

const wrongLogin = (app: ReturnType<typeof createTestApp>) =>
  request(app)
    .post('/api/auth/login')
    .send({ email: 'nobody@example.com', password: 'whatever-123' });

describe('rate limit on /api/auth', () => {
  it('answers 429 RATE_LIMITED with Retry-After once the budget is spent', async () => {
    const app = createTestApp(prisma, { authRateLimit: LIMIT });

    const statuses: number[] = [];
    for (let attempt = 0; attempt < LIMIT.max; attempt += 1) {
      statuses.push((await wrongLogin(app)).status);
    }
    const blocked = await wrongLogin(app);

    expect(statuses).toEqual([401, 401, 401]);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });
});
