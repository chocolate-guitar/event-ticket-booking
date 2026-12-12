import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';

describe('malformed JSON bodies', () => {
  const app = createApp({ isDatabaseUp: async () => true });

  it('answers 400 with a clear error instead of a 500 when the body is not valid JSON', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "asha@example.com", ');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: { code: 'MALFORMED_JSON', message: 'Request body is not valid JSON' },
    });
  });
});
