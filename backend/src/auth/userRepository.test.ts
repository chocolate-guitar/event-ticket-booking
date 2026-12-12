import { describe, expect, it } from 'vitest';
import type { PrismaClient } from '../generated/prisma/client.js';
import { EmailAlreadyRegisteredError } from './errors.js';
import { PrismaUserRepository } from './userRepository.js';

/** A Prisma stand-in whose user.create fails with the given error. Only used to inject a failure. */
function prismaFailingWith(error: unknown): PrismaClient {
  return {
    user: {
      create: () => Promise.reject(error),
    },
  } as unknown as PrismaClient;
}

describe('PrismaUserRepository.create', () => {
  it('rethrows a failure that is not a duplicate email instead of reporting "already registered"', async () => {
    const outage = new Error('connection terminated');
    const repository = new PrismaUserRepository(prismaFailingWith(outage));

    const attempt = repository.create({
      name: 'Asha',
      email: 'asha@example.com',
      passwordHash: 'h',
    });

    await expect(attempt).rejects.toBe(outage);
    await expect(attempt).rejects.not.toBeInstanceOf(EmailAlreadyRegisteredError);
  });
});
