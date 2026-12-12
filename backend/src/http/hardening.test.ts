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
});
