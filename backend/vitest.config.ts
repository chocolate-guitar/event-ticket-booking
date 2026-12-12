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
      // Entry points are thin glue: server.ts is smoke-run by hand, seed.ts is tested by spawning it
      // (a child process, so its coverage is not visible here).
      exclude: [
        'src/generated/**',
        'src/server.ts',
        'src/seed.ts',
        'src/**/*.test.ts',
        'src/types/**',
      ],
      reporter: ['text', 'html', 'json-summary'],
      // CLAUDE.md rule 7. Business rules live in services, so they get the stricter bar.
      // The glob picks up every *Service.ts file, including services added in later phases.
      thresholds: {
        statements: 90,
        branches: 90,
        functions: 90,
        lines: 90,
        'src/**/*Service.ts': {
          statements: 95,
          branches: 95,
          functions: 95,
          lines: 95,
        },
      },
    },
  },
});
