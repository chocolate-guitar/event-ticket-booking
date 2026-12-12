import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { createApp } from './app.js';
import { buildApiRoutes } from './container.js';
import { loadConfig } from './config.js';
import { systemClock } from './shared/clock.js';
import { createDatabaseProbe } from './db/databaseProbe.js';
import { PrismaClient } from './generated/prisma/client.js';

const config = loadConfig();
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: config.databaseUrl }),
});
const app = createApp({
  isDatabaseUp: createDatabaseProbe(prisma),
  corsOrigin: config.corsOrigin,
  ...(config.authRateLimit === undefined ? {} : { authRateLimit: config.authRateLimit }),
  apiRoutes: buildApiRoutes({ prisma, config, clock: systemClock }),
});

app.listen(config.port, () => {
  console.log(`API listening on http://localhost:${config.port}`);
});
