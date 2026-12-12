import bcrypt from 'bcryptjs';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { loadBcryptRounds } from '../config.js';
import { BcryptPasswordHasher } from '../auth/passwordHasher.js';
import { PrismaUserRepository } from '../auth/userRepository.js';
import { createTestPrisma, resetDatabase } from '../../test/helpers/db.js';
import { seedAdmin } from './seedAdmin.js';

const prisma = createTestPrisma();
const users = new PrismaUserRepository(prisma);
const hasher = new BcryptPasswordHasher(loadBcryptRounds());

const env = { ADMIN_EMAIL: 'admin@example.com', ADMIN_PASSWORD: 'admin-pass-123' };

beforeEach(async () => {
  await resetDatabase(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('seedAdmin', () => {
  it('creates an ADMIN from ADMIN_EMAIL and ADMIN_PASSWORD with a hashed, normalised login', async () => {
    const result = await seedAdmin(
      { ADMIN_EMAIL: '  Admin@Example.COM ', ADMIN_PASSWORD: env.ADMIN_PASSWORD },
      users,
      hasher,
    );

    expect(result).toBe('created');
    const admin = await prisma.user.findFirstOrThrow();
    expect(admin.role).toBe('ADMIN');
    expect(admin.email).toBe('admin@example.com');
    expect(admin.passwordHash).not.toBe(env.ADMIN_PASSWORD);
    expect(await bcrypt.compare(env.ADMIN_PASSWORD, admin.passwordHash)).toBe(true);
  });

  it('does not create a second admin or touch the existing one when run twice', async () => {
    await seedAdmin(env, users, hasher);
    const before = await prisma.user.findFirstOrThrow();

    const secondRun = await seedAdmin(
      { ...env, ADMIN_PASSWORD: 'a-different-password-456' },
      users,
      hasher,
    );

    expect(secondRun).toBe('already-exists');
    expect(await prisma.user.count()).toBe(1);
    const after = await prisma.user.findFirstOrThrow();
    expect(after.passwordHash).toBe(before.passwordHash);
  });

  it.each([
    ['ADMIN_EMAIL', { ADMIN_PASSWORD: env.ADMIN_PASSWORD }, /ADMIN_EMAIL/],
    ['ADMIN_PASSWORD', { ADMIN_EMAIL: env.ADMIN_EMAIL }, /ADMIN_PASSWORD/],
    ['an empty ADMIN_EMAIL', { ...env, ADMIN_EMAIL: '' }, /ADMIN_EMAIL/],
    ['a blank ADMIN_PASSWORD', { ...env, ADMIN_PASSWORD: '   ' }, /ADMIN_PASSWORD/],
  ])('fails with a clear message when %s is missing', async (_label, partialEnv, expected) => {
    await expect(seedAdmin(partialEnv, users, hasher)).rejects.toThrow(expected);
    await expect(seedAdmin(partialEnv, users, hasher)).rejects.toThrow(/is required|are required/);
    expect(await prisma.user.count()).toBe(0);
  });

  it('names both variables when both are missing', async () => {
    await expect(seedAdmin({}, users, hasher)).rejects.toThrow(/ADMIN_EMAIL.*ADMIN_PASSWORD/);
  });

  it.each([
    [
      'a too-short ADMIN_PASSWORD',
      { ...env, ADMIN_PASSWORD: 'short' },
      /ADMIN_PASSWORD.*8 characters/,
    ],
    ['a malformed ADMIN_EMAIL', { ...env, ADMIN_EMAIL: 'not-an-email' }, /ADMIN_EMAIL.*email/i],
  ])(
    'applies the same rules as register: rejects %s and creates no user',
    async (_label, badEnv, expected) => {
      await expect(seedAdmin(badEnv, users, hasher)).rejects.toThrow(expected);
      expect(await prisma.user.count()).toBe(0);
    },
  );
});
