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
  it('hashes with the cost from the config, which is the cheap one (4) in the test environment', async () => {
    await request(app).post('/api/auth/register').send(validBody);

    const stored = await prisma.user.findFirstOrThrow();
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$04\$/);
  });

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

  it('rejects a second registration with the same email using 409 and a clear message', async () => {
    await request(app).post('/api/auth/register').send(validBody);

    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...validBody, name: 'Someone Else' });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: {
        code: 'EMAIL_ALREADY_REGISTERED',
        message: 'An account with this email already exists',
      },
    });
    expect(await prisma.user.count()).toBe(1);
  });

  it('trims and lowercases the email before storing it and before checking for duplicates', async () => {
    const first = await request(app)
      .post('/api/auth/register')
      .send({ ...validBody, email: '  Asha@Example.COM  ' });

    expect(first.status).toBe(201);
    expect(first.body.email).toBe('asha@example.com');
    const stored = await prisma.user.findFirstOrThrow();
    expect(stored.email).toBe('asha@example.com');

    const duplicate = await request(app)
      .post('/api/auth/register')
      .send({ ...validBody, email: 'ASHA@example.com' });
    expect(duplicate.status).toBe(409);
  });

  it.each(['not-an-email', 'missing-at.example.com', 'a@', '', '   '])(
    'rejects the invalid email %j with 400 and a message naming the email',
    async (email) => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({ ...validBody, email });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(response.body.error.message).toMatch(/email/i);
      expect(await prisma.user.count()).toBe(0);
    },
  );

  it.each(['', 'short', '1234567'])(
    'rejects the too-short password %j with 400 and a message naming the password',
    async (password) => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({ ...validBody, password });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(response.body.error.message).toMatch(/password/i);
      expect(await prisma.user.count()).toBe(0);
    },
  );

  it('accepts a password of exactly 8 characters', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...validBody, password: '12345678' });

    expect(response.status).toBe(201);
  });

  it.each([
    ['73 ASCII characters', 'a'.repeat(73)],
    ['37 two-byte characters (74 bytes)', 'é'.repeat(37)],
  ])('rejects a password of %s because bcrypt only reads 72 bytes', async (_label, password) => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...validBody, password });

    expect(response.status).toBe(400);
    expect(response.body.error.message).toMatch(/password.*72/i);
    expect(await prisma.user.count()).toBe(0);
  });

  it('accepts a password of exactly 72 bytes', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...validBody, password: 'a'.repeat(72) });

    expect(response.status).toBe(201);
  });

  it.each(['', '   '])(
    'rejects the blank name %j with 400 and a message naming the name',
    async (name) => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({ ...validBody, name });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(response.body.error.message).toMatch(/name/i);
      expect(await prisma.user.count()).toBe(0);
    },
  );

  it('stores and returns the name without surrounding spaces', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...validBody, name: '  Asha Rao  ' });

    expect(response.body.name).toBe('Asha Rao');
    expect((await prisma.user.findFirstOrThrow()).name).toBe('Asha Rao');
  });

  it('ignores a role sent in the body: the user is always created as USER', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...validBody, role: 'ADMIN' });

    expect(response.status).toBe(201);
    expect(response.body.role).toBe('USER');
    expect((await prisma.user.findFirstOrThrow()).role).toBe('USER');
  });

  it('strips unknown fields instead of rejecting them or saving them', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({
        ...validBody,
        isAdmin: true,
        id: 'chosen-by-attacker',
        passwordHash: 'chosen-by-attacker',
        createdAt: '2000-01-01T00:00:00.000Z',
      });

    expect(response.status).toBe(201);
    expect(response.body).not.toHaveProperty('isAdmin');
    expect(response.body.id).not.toBe('chosen-by-attacker');
    const stored = await prisma.user.findFirstOrThrow();
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(stored.createdAt.getFullYear()).toBeGreaterThan(2000);
  });
});
