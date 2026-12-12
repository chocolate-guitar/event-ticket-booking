import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { emailSchema } from './auth/authSchemas.js';
import { BcryptPasswordHasher } from './auth/passwordHasher.js';
import { PrismaUserRepository } from './auth/userRepository.js';
import { ConfigError, loadBcryptRounds, loadDatabaseUrl } from './config.js';
import { PrismaClient } from './generated/prisma/client.js';
import { seedAdmin } from './seed/seedAdmin.js';

/** Entry point for `npm run seed`: creates the admin from ADMIN_EMAIL / ADMIN_PASSWORD. */
async function main(): Promise<void> {
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: loadDatabaseUrl() }),
  });
  try {
    const result = await seedAdmin(
      process.env,
      new PrismaUserRepository(prisma),
      new BcryptPasswordHasher(loadBcryptRounds()),
    );
    const email = emailSchema.parse(process.env.ADMIN_EMAIL);
    console.log(
      result === 'created'
        ? `Admin ${email} created.`
        : `Admin ${email} already exists, left unchanged.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  // A ConfigError is a mistake in the setup: show just the message, not a stack trace.
  console.error(error instanceof ConfigError ? error.message : error);
  process.exitCode = 1;
});
