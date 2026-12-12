import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../../test/helpers/app.js';
import { createTestPrisma, resetDatabase } from '../../test/helpers/db.js';

const prisma = createTestPrisma();
const app = createTestApp(prisma);

const validBody = { name: 'Asha Rao', email: 'asha@example.com', password: 'correct-horse' };

beforeEach(async () => {
  await resetDatabase(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('POST /api/auth/register', () => {
  it('creates the user and returns 201 with id, name and email but no password hash', async () => {
    const response = await request(app).post('/api/auth/register').send(validBody);

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ name: 'Asha Rao', email: 'asha@example.com' });
    expect(typeof response.body.id).toBe('string');
    expect(response.body).not.toHaveProperty('passwordHash');
    expect(response.body).not.toHaveProperty('password');
  });

  it('stores a bcrypt hash of the password, never the password itself', async () => {
    await request(app).post('/api/auth/register').send(validBody);

    const stored = await prisma.user.findFirstOrThrow({ where: { email: 'asha@example.com' } });
    expect(stored.passwordHash).not.toBe(validBody.password);
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(await bcrypt.compare(validBody.password, stored.passwordHash)).toBe(true);
  });
});
