import { describe, expect, it } from 'vitest';
import { BcryptPasswordHasher } from '../auth/passwordHasher.js';
import type { UserRepository } from '../auth/userRepository.js';
import { loadBcryptRounds } from '../config.js';
import { seedAdmin } from './seedAdmin.js';

describe('seedAdmin', () => {
  it('rethrows an unexpected repository failure instead of reporting success or "already-exists"', async () => {
    const outage = new Error('connection terminated');
    const failingUsers: UserRepository = {
      create: () => Promise.reject(outage),
      findByEmail: () => Promise.resolve(null),
    };

    const attempt = seedAdmin(
      { ADMIN_EMAIL: 'admin@example.com', ADMIN_PASSWORD: 'admin-pass-123' },
      failingUsers,
      new BcryptPasswordHasher(loadBcryptRounds()),
    );

    await expect(attempt).rejects.toBe(outage);
  });
});
