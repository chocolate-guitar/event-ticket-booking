import { PrismaPg } from '@prisma/adapter-pg';
import { describe, expect, it } from 'vitest';
import { PrismaClient } from '../generated/prisma/client.js';
import { createDatabaseProbe } from './databaseProbe.js';

describe('createDatabaseProbe', () => {
  it('reports the database as down when the connection fails', async () => {
    // Nothing listens on port 1, so every query fails with "connection refused".
    const unreachable = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: 'postgresql://postgres:postgres@127.0.0.1:1/nope',
      }),
    });

    const isUp = await createDatabaseProbe(unreachable)();

    expect(isUp).toBe(false);
    await unreachable.$disconnect();
  });
});
