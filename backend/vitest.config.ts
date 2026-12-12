import { defineConfig } from 'vitest/config';
import { TEST_DATABASE_URL } from './test/testDatabaseUrl.js';

// Integration tests talk to a real PostgreSQL (the `event_booking_test` database),
// never to an in-memory substitute. They share one database, so files run one at a time.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    globalSetup: ['./test/globalSetup.ts'],
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      // The app and Prisma read DATABASE_URL, so point it at the test database here.
      DATABASE_URL: TEST_DATABASE_URL,
    },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/generated/**', 'src/server.ts', 'src/**/*.test.ts'],
      reporter: ['text', 'html', 'json-summary'],
    },
  },
});
