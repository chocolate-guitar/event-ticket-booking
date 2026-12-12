import express, { type Express } from 'express';
import type { DatabaseProbe } from './db/databaseProbe.js';

/** Everything the HTTP layer needs from the outside world, injected so it can be faked in tests. */
export interface AppDependencies {
  isDatabaseUp: DatabaseProbe;
}

/** Builds the Express app. It is a factory (not a singleton) so each test gets its own instance. */
export function createApp({ isDatabaseUp }: AppDependencies): Express {
  const app = express();
  app.use(express.json());

  app.get('/api/health', async (_req, res) => {
    const databaseUp = await isDatabaseUp();
    res
      .status(databaseUp ? 200 : 503)
      .json({ status: databaseUp ? 'ok' : 'degraded', database: databaseUp ? 'up' : 'down' });
  });

  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
  });

  return app;
}
