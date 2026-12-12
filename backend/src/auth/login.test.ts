import { jwtVerify } from 'jose';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, TEST_JWT_SECRET } from '../../test/helpers/app.js';
import { FakeClock } from '../../test/helpers/clock.js';
import { createTestPrisma, resetDatabase } from '../../test/helpers/db.js';

const prisma = createTestPrisma();
const clock = new FakeClock(new Date('2030-01-01T10:00:00.000Z'));
const app = createTestApp(prisma, { clock });

const credentials = { email: 'asha@example.com', password: 'correct-horse' };

async function registerAsha() {
  return request(app)
    .post('/api/auth/register')
    .send({ name: 'Asha Rao', ...credentials });
}

beforeEach(async () => {
  await resetDatabase(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('POST /api/auth/login', () => {
  it('returns 200 with a signed JWT and the public user for valid credentials', async () => {
    const registered = await registerAsha();

    const response = await request(app).post('/api/auth/login').send(credentials);

    expect(response.status).toBe(200);
    expect(response.body.user).toEqual({
      id: registered.body.id,
      name: 'Asha Rao',
      email: 'asha@example.com',
      role: 'USER',
    });
    const { payload } = await jwtVerify(
      response.body.token,
      new TextEncoder().encode(TEST_JWT_SECRET),
      { currentDate: clock.now() },
    );
    expect(payload.sub).toBe(registered.body.id);
    expect(payload.role).toBe('USER');
    expect(payload.exp! - payload.iat!).toBe(3600);
    expect(payload.iat).toBe(Math.floor(clock.now().getTime() / 1000));
  });

  it('rejects a wrong password with 401 and no token', async () => {
    await registerAsha();

    const response = await request(app)
      .post('/api/auth/login')
      .send({ ...credentials, password: 'not-the-password' });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' },
    });
  });

  it('rejects an unknown email with the same 401 response as a wrong password', async () => {
    await registerAsha();
    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ ...credentials, password: 'not-the-password' });

    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'correct-horse' });

    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
  });

  it('trims and lowercases the email, exactly as register does', async () => {
    await registerAsha();

    const response = await request(app)
      .post('/api/auth/login')
      .send({ ...credentials, email: '  ASHA@Example.COM  ' });

    expect(response.status).toBe(200);
    expect(response.body.user.email).toBe('asha@example.com');
  });

  it.each([
    ['an empty body', {}],
    ['no password', { email: 'asha@example.com' }],
    ['no email', { password: 'correct-horse' }],
    ['a non-string email', { email: 123, password: 'correct-horse' }],
  ])('rejects %s with 400', async (_label, body) => {
    const response = await request(app).post('/api/auth/login').send(body);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});
