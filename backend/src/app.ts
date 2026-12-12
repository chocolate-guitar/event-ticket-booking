import cors from 'cors';
import express, { type Express, type Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import type { RateLimitConfig } from './config.js';
import type { DatabaseProbe } from './db/databaseProbe.js';
import { errorHandler } from './http/errorHandler.js';
import { TooManyRequestsError } from './shared/errors.js';

/** Everything the HTTP layer needs from the outside world, injected so it can be faked in tests. */
export interface AppDependencies {
  isDatabaseUp: DatabaseProbe;
  /** Feature routers, each mounted under /api<path>. */
  apiRoutes?: ApiRoute[];
  /** The one browser origin allowed to call the API (the frontend). Without it no origin is allowed. */
  corsOrigin?: string;
  /** Limits requests to /api/auth. Without it there is no limit (tests switch it off this way). */
  authRateLimit?: RateLimitConfig;
}

export interface ApiRoute {
  path: string;
  router: Router;
}

/** Builds the Express app. It is a factory (not a singleton) so each test gets its own instance. */
export function createApp({
  isDatabaseUp,
  apiRoutes = [],
  corsOrigin,
  authRateLimit,
}: AppDependencies): Express {
  const app = express();
  // Security headers on every response (helmet also removes X-Powered-By).
  app.use(helmet());
  // Before the routes, so a browser's preflight (OPTIONS) is answered without needing a token.
  if (corsOrigin !== undefined) {
    app.use(cors({ origin: [corsOrigin] }));
  }
  if (authRateLimit !== undefined) {
    // Limits password guessing and account spam. Mounted before the body parser, so a blocked
    // request costs almost nothing. Retry-After is set by the library; the body goes through the
    // normal error handler so it has the same shape as every other error.
    app.use(
      '/api/auth',
      rateLimit({
        windowMs: authRateLimit.windowMs,
        limit: authRateLimit.max,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        handler: (_req, _res, next) => next(new TooManyRequestsError()),
      }),
    );
  }
  app.use(express.json());

  app.get('/api/health', async (_req, res) => {
    const databaseUp = await isDatabaseUp();
    res
      .status(databaseUp ? 200 : 503)
      .json({ status: databaseUp ? 'ok' : 'degraded', database: databaseUp ? 'up' : 'down' });
  });

  for (const { path, router } of apiRoutes) {
    app.use(`/api${path}`, router);
  }

  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
  });

  app.use(errorHandler);

  return app;
}
