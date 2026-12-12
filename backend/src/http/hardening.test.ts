import { Router } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';

// None of these tests need a database: they only look at headers and status codes of the HTTP layer.
const FRONTEND = 'http://localhost:5173';

describe('security headers (helmet)', () => {
  it("sends helmet's headers and does not announce Express", async () => {
    const app = createApp({ isDatabaseUp: async () => true });

    const response = await request(app).get('/api/health');

    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });
});

describe('CORS', () => {
  it('lets the configured frontend origin call the API', async () => {
    const app = createApp({ isDatabaseUp: async () => true, corsOrigin: FRONTEND });

    const response = await request(app).get('/api/health').set('Origin', FRONTEND);

    expect(response.headers['access-control-allow-origin']).toBe(FRONTEND);
  });

  it('sends no CORS headers to any other origin', async () => {
    const app = createApp({ isDatabaseUp: async () => true, corsOrigin: FRONTEND });

    const response = await request(app).get('/api/health').set('Origin', 'http://evil.example');

    expect(response.status).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('sends no CORS headers when no origin is configured', async () => {
    const app = createApp({ isDatabaseUp: async () => true });

    const response = await request(app).get('/api/health').set('Origin', FRONTEND);

    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('answers a preflight for a JSON request with a token before any route asks for one', async () => {
    // A route that refuses everyone, standing in for the token check.
    const guarded = Router();
    guarded.use((_req, res) => res.status(401).json({}));
    const app = createApp({
      isDatabaseUp: async () => true,
      corsOrigin: FRONTEND,
      apiRoutes: [{ path: '/events', router: guarded }],
    });

    const response = await request(app)
      .options('/api/events/some-id/book')
      .set('Origin', FRONTEND)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'authorization,content-type');

    expect(response.status).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe(FRONTEND);
    expect(response.headers['access-control-allow-headers']).toMatch(/authorization/i);
    expect(response.headers['access-control-allow-methods']).toMatch(/POST/);
  });
});
