import type { Express } from 'express';
import request from 'supertest';
import { BcryptPasswordHasher } from '../../src/auth/passwordHasher.js';
import { loadBcryptRounds } from '../../src/config.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';

const hasher = new BcryptPasswordHasher(loadBcryptRounds());
const PASSWORD = 'correct-horse';

export interface LoggedInUser {
  id: string;
  token: string;
  /** Ready to pass to supertest's .set('Authorization', ...). */
  authorization: string;
}

/** Creates a user with the given role directly in the database, then logs in through the real API. */
export async function createUserAndLogin(
  app: Express,
  prisma: PrismaClient,
  role: 'USER' | 'ADMIN',
  email = `${role.toLowerCase()}@example.com`,
): Promise<LoggedInUser> {
  const user = await prisma.user.create({
    data: { name: `Test ${role}`, email, passwordHash: await hasher.hash(PASSWORD), role },
  });
  const response = await request(app).post('/api/auth/login').send({ email, password: PASSWORD });
  const token = response.body.token as string;
  return { id: user.id, token, authorization: `Bearer ${token}` };
}
