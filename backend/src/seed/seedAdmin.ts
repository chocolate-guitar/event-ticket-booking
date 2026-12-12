import type { PasswordHasher } from '../auth/passwordHasher.js';
import type { UserRepository } from '../auth/userRepository.js';

export type SeedResult = 'created';

/** Creates the first administrator from ADMIN_EMAIL / ADMIN_PASSWORD. */
export async function seedAdmin(
  env: NodeJS.ProcessEnv,
  users: UserRepository,
  hasher: PasswordHasher,
): Promise<SeedResult> {
  await users.create({
    name: 'Administrator',
    email: env.ADMIN_EMAIL!.trim().toLowerCase(),
    passwordHash: await hasher.hash(env.ADMIN_PASSWORD!),
    role: 'ADMIN',
  });
  return 'created';
}
