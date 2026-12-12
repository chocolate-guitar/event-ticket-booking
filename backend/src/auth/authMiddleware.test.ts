import express, { type Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { TEST_JWT_SECRET } from '../../test/helpers/app.js';
import { FakeClock } from '../../test/helpers/clock.js';
import { errorHandler } from '../http/errorHandler.js';
import { authenticate, requireRole } from './authMiddleware.js';
import { TokenService } from './tokenService.js';

const START = new Date('2030-01-01T10:00:00.000Z');
const clock = new FakeClock(START);
const tokens = new TokenService(TEST_JWT_SECRET, 3600, clock);

/** A tiny app with one protected route, so the middleware is tested on its own. */
function buildApp(): Express {
  const app = express();
  app.get('/protected', authenticate(tokens), (req, res) => {
    res.json({ user: req.user });
  });
  app.use(errorHandler);
  return app;
}

function validToken(): Promise<string> {
  return tokens.issue({ id: 'user-123', role: 'USER' });
}

describe('authenticate', () => {
  beforeEach(() => clock.set(START));

  it('rejects a request without an Authorization header with 401', async () => {
    const response = await request(buildApp()).get('/protected');

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: { code: 'UNAUTHENTICATED', message: 'Authentication required' },
    });
  });

  it('lets a request with a valid token through and exposes the user to the handler', async () => {
    const token = await tokens.issue({ id: 'user-123', role: 'USER' });

    const response = await request(buildApp())
      .get('/protected')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.user).toEqual({ id: 'user-123', role: 'USER' });
  });

  it.each([
    ['a token that is not a JWT', () => 'Bearer garbage'],
    ['a JWT-shaped string with junk parts', () => 'Bearer a.b.c'],
    ['the Bearer word with no token', () => 'Bearer'],
    ['a different auth scheme', () => 'Basic dXNlcjpwYXNz'],
    ['a valid token under the wrong scheme', async () => `Token ${await validToken()}`],
    ['a valid token with no scheme at all', async () => validToken()],
  ])('rejects %s with 401', async (_label, makeHeader) => {
    const response = await request(buildApp())
      .get('/protected')
      .set('Authorization', await makeHeader());

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: { code: 'UNAUTHENTICATED', message: 'Invalid or expired token' },
    });
  });

  it('rejects a token whose payload was altered after signing with 401', async () => {
    const [header, , signature] = (await validToken()).split('.') as [string, string, string];
    const forgedPayload = Buffer.from(
      JSON.stringify({ sub: 'user-123', role: 'ADMIN', iat: 1, exp: 9999999999 }),
    ).toString('base64url');

    const response = await request(buildApp())
      .get('/protected')
      .set('Authorization', `Bearer ${header}.${forgedPayload}.${signature}`);

    expect(response.status).toBe(401);
    expect(response.body.error.message).toBe('Invalid or expired token');
  });

  it('rejects a token signed with a different secret with 401', async () => {
    const stranger = new TokenService('another-secret-another-secret-0123456789', 3600, clock);
    const token = await stranger.issue({ id: 'user-123', role: 'ADMIN' });

    const response = await request(buildApp())
      .get('/protected')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(401);
  });

  describe('expiry (tokens last 3600 seconds, time comes from the injected Clock)', () => {
    async function getWithTokenIssuedAtStart(secondsLater: number) {
      const token = await validToken();
      clock.advance(secondsLater * 1000);
      return request(buildApp()).get('/protected').set('Authorization', `Bearer ${token}`);
    }

    it('still accepts the token one second before it expires', async () => {
      expect((await getWithTokenIssuedAtStart(3599)).status).toBe(200);
    });

    it('rejects the token at the exact second it expires', async () => {
      const response = await getWithTokenIssuedAtStart(3600);

      expect(response.status).toBe(401);
      expect(response.body.error.message).toBe('Invalid or expired token');
    });

    it('rejects the token long after it expired', async () => {
      expect((await getWithTokenIssuedAtStart(24 * 3600)).status).toBe(401);
    });
  });
});

describe('requireRole', () => {
  /** One route that only an ADMIN may use, behind authenticate. */
  function buildAdminApp(): Express {
    const app = express();
    app.get('/admin', authenticate(tokens), requireRole('ADMIN'), (_req, res) => {
      res.json({ secret: 'admin-only' });
    });
    app.use(errorHandler);
    return app;
  }

  beforeEach(() => clock.set(START));

  it('answers 403 when an authenticated USER calls an admin route', async () => {
    const token = await tokens.issue({ id: 'user-123', role: 'USER' });

    const response = await request(buildAdminApp())
      .get('/admin')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      error: { code: 'FORBIDDEN', message: 'You do not have permission to perform this action' },
    });
  });

  it('lets an authenticated ADMIN through to the admin route', async () => {
    const token = await tokens.issue({ id: 'admin-1', role: 'ADMIN' });

    const response = await request(buildAdminApp())
      .get('/admin')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ secret: 'admin-only' });
  });

  it('answers 401 (not 403) when there is no token at all, because authenticate runs first', async () => {
    const response = await request(buildAdminApp()).get('/admin');

    expect(response.status).toBe(401);
  });
});
