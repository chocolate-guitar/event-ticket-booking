import express, { type Express } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { TEST_JWT_SECRET } from '../../test/helpers/app.js';
import { FakeClock } from '../../test/helpers/clock.js';
import { errorHandler } from '../http/errorHandler.js';
import { authenticate } from './authMiddleware.js';
import { TokenService } from './tokenService.js';

const clock = new FakeClock(new Date('2030-01-01T10:00:00.000Z'));
const tokens = new TokenService(TEST_JWT_SECRET, 3600, clock);

/** A tiny app with one protected route, so the middleware is tested on its own. */
function buildApp(): Express {
  const app = express();
  app.get('/protected', authenticate(tokens), (_req, res) => {
    res.json({ ok: true });
  });
  app.use(errorHandler);
  return app;
}

describe('authenticate', () => {
  it('rejects a request without an Authorization header with 401', async () => {
    const response = await request(buildApp()).get('/protected');

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: { code: 'UNAUTHENTICATED', message: 'Authentication required' },
    });
  });
});
