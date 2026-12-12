import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { createDatabaseProbe } from '../db/databaseProbe.js';
import { createTestPrisma, resetDatabase } from '../../test/helpers/db.js';

const prisma = createTestPrisma();

beforeEach(async () => {
  await resetDatabase(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('GET /api/health', () => {
  it('reports ok and database up when the real test database is reachable', async () => {
    const app = createApp({ isDatabaseUp: createDatabaseProbe(prisma) });

    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok', database: 'up' });
  });

  it('reports 503 and database down when the database check fails', async () => {
    const app = createApp({ isDatabaseUp: async () => false });

    const response = await request(app).get('/api/health');

    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: 'degraded', database: 'down' });
  });

  it('answers unknown routes with a JSON 404', async () => {
    const app = createApp({ isDatabaseUp: async () => true });

    const response = await request(app).get('/api/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'Route not found' },
    });
  });
});
