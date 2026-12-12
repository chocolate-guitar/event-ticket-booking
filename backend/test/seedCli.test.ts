import { spawnSync } from 'node:child_process';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestPrisma, resetDatabase } from './helpers/db.js';
import { TEST_DATABASE_URL } from './testDatabaseUrl.js';

const prisma = createTestPrisma();

/** Runs `npm run seed`'s script for real, against the test database, with exactly this environment. */
function runSeed(extraEnv: Record<string, string>) {
  return spawnSync('npx', ['tsx', 'src/seed.ts'], {
    cwd: process.cwd(),
    encoding: 'utf8',
    env: { PATH: process.env.PATH, NODE_ENV: 'test', DATABASE_URL: TEST_DATABASE_URL, ...extraEnv },
  });
}

beforeEach(async () => {
  await resetDatabase(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('npm run seed (src/seed.ts)', () => {
  it('creates the admin from ADMIN_EMAIL and ADMIN_PASSWORD, and says so', () => {
    const result = runSeed({ ADMIN_EMAIL: 'boss@example.com', ADMIN_PASSWORD: 'boss-pass-123' });

    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/Admin boss@example\.com created/);
  });

  it('on a second run reports that the admin already exists and exits 0', async () => {
    const env = { ADMIN_EMAIL: 'boss@example.com', ADMIN_PASSWORD: 'boss-pass-123' };
    runSeed(env);

    const second = runSeed(env);

    expect(second.status).toBe(0);
    expect(second.stdout).toMatch(/already exists/);
    expect(await prisma.user.count()).toBe(1);
  });

  it('exits with code 1 and prints which variable is missing', () => {
    const result = runSeed({ ADMIN_EMAIL: '', ADMIN_PASSWORD: 'boss-pass-123' });

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/ADMIN_EMAIL is required/);
  });
});
