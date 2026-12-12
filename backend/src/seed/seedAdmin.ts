import type { PasswordHasher } from '../auth/passwordHasher.js';
import { EmailAlreadyRegisteredError } from '../auth/errors.js';
import type { UserRepository } from '../auth/userRepository.js';

export type SeedResult = 'created' | 'already-exists';

/** Creates the first administrator from ADMIN_EMAIL / ADMIN_PASSWORD. */
export async function seedAdmin(
  env: NodeJS.ProcessEnv,
  users: UserRepository,
  hasher: PasswordHasher,
): Promise<SeedResult> {
  try {
    await users.create({
      name: 'Administrator',
      email: env.ADMIN_EMAIL!.trim().toLowerCase(),
      passwordHash: await hasher.hash(env.ADMIN_PASSWORD!),
      role: 'ADMIN',
    });
  } catch (error) {
    // The unique email index makes the seed safe to repeat: an existing account is left untouched.
    if (error instanceof EmailAlreadyRegisteredError) {
      return 'already-exists';
    }
    throw error;
  }
  return 'created';
}
