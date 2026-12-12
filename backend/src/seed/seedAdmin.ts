import type { PasswordHasher } from '../auth/passwordHasher.js';
import { ConfigError } from '../config.js';
import { EmailAlreadyRegisteredError } from '../auth/errors.js';
import type { UserRepository } from '../auth/userRepository.js';

export type SeedResult = 'created' | 'already-exists';

/** Creates the first administrator from ADMIN_EMAIL / ADMIN_PASSWORD. */
export async function seedAdmin(
  env: NodeJS.ProcessEnv,
  users: UserRepository,
  hasher: PasswordHasher,
): Promise<SeedResult> {
  const { email, password } = readCredentials(env);
  try {
    await users.create({
      name: 'Administrator',
      email: email.trim().toLowerCase(),
      passwordHash: await hasher.hash(password),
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

/** Reads both variables, or fails once with a message naming every one that is missing. */
function readCredentials(env: NodeJS.ProcessEnv): { email: string; password: string } {
  const email = env.ADMIN_EMAIL;
  const password = env.ADMIN_PASSWORD;
  const missing = [
    ...(email?.trim() ? [] : ['ADMIN_EMAIL']),
    ...(password?.trim() ? [] : ['ADMIN_PASSWORD']),
  ];
  if (missing.length > 0) {
    const verb = missing.length === 1 ? 'is' : 'are';
    throw new ConfigError(
      `${missing.join(' and ')} ${verb} required to seed the admin. Set it in backend/.env`,
    );
  }
  return { email: email as string, password: password as string };
}
