import type { PasswordHasher } from '../auth/passwordHasher.js';
import { registerSchema } from '../auth/authSchemas.js';
import { ConfigError } from '../config.js';
import { EmailAlreadyRegisteredError } from '../auth/errors.js';
import type { UserRepository } from '../auth/userRepository.js';

const ADMIN_NAME = 'Administrator';

/** Maps a register-schema field back to the environment variable the person has to fix. */
const ENV_NAME_BY_FIELD: Record<string, string> = {
  email: 'ADMIN_EMAIL',
  password: 'ADMIN_PASSWORD',
};

export type SeedResult = 'created' | 'already-exists';

/** Creates the first administrator from ADMIN_EMAIL / ADMIN_PASSWORD. */
export async function seedAdmin(
  env: NodeJS.ProcessEnv,
  users: UserRepository,
  hasher: PasswordHasher,
): Promise<SeedResult> {
  const { email, password } = readCredentials(env);
  // Same rules as sign-up (valid email, password length), and the same email normalisation.
  const parsed = registerSchema.safeParse({ name: ADMIN_NAME, email, password });
  if (!parsed.success) {
    throw new ConfigError(
      parsed.error.issues
        .map((issue) => `${ENV_NAME_BY_FIELD[String(issue.path[0])] ?? 'ADMIN'}: ${issue.message}`)
        .join('; '),
    );
  }
  try {
    await users.create({
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash: await hasher.hash(parsed.data.password),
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
