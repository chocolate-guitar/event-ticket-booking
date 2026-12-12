import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';

// None of these tests need a database: they only look at headers and status codes of the HTTP layer.
describe('security headers (helmet)', () => {
  it("sends helmet's headers and does not announce Express", async () => {
    const app = createApp({ isDatabaseUp: async () => true });

    const response = await request(app).get('/api/health');

    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });
});
