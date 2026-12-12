import bcrypt from 'bcryptjs';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { BcryptPasswordHasher } from '../auth/passwordHasher.js';
import { PrismaUserRepository } from '../auth/userRepository.js';
import { createTestPrisma, resetDatabase } from '../../test/helpers/db.js';
import { seedAdmin } from './seedAdmin.js';

const prisma = createTestPrisma();
const users = new PrismaUserRepository(prisma);
const hasher = new BcryptPasswordHasher();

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
});
