import { Router } from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('errorHandler', () => {
  it('answers 500 INTERNAL_ERROR for an unexpected failure, logs it, and leaks no details', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const router = Router();
    router.get('/boom', () => {
      throw new Error('connection to db.internal refused');
    });
    const app = createApp({ isDatabaseUp: async () => true, apiRoutes: [{ path: '/t', router }] });

    const response = await request(app).get('/api/t/boom');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
    });
    expect(JSON.stringify(response.body)).not.toContain('db.internal');
    expect(logged).toHaveBeenCalledOnce();
  });
});
