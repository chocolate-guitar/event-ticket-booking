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

  it('counts register and login against the same budget', async () => {
    const app = createTestApp(prisma, { authRateLimit: LIMIT });

    await wrongLogin(app);
    await wrongLogin(app);
    const register = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Rate Test', email: 'rate@example.com', password: 'correct-horse' });
    const blocked = await wrongLogin(app);

    expect(register.status).toBe(201);
    expect(blocked.status).toBe(429);
  });

  it('does not limit anything outside /api/auth', async () => {
    const app = createTestApp(prisma, { authRateLimit: LIMIT });
    for (let attempt = 0; attempt <= LIMIT.max; attempt += 1) {
      await wrongLogin(app);
    }

    const events = await request(app).get('/api/events');

    expect(events.status).toBe(401);
  });

  it('applies no limit when none is configured, which is how every other test runs', async () => {
    const app = createTestApp(prisma);

    const statuses: number[] = [];
    for (let attempt = 0; attempt < 8; attempt += 1) {
      statuses.push((await wrongLogin(app)).status);
    }

    expect(new Set(statuses)).toEqual(new Set([401]));
  });
});
