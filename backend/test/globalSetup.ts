import { execSync } from 'node:child_process';
import { TEST_DATABASE_URL } from './testDatabaseUrl.js';

/**
 * Runs once before the whole test run: brings the test database schema up to date.
 * Fails fast, with a hint, if PostgreSQL is not running.
 */
export default function setup(): void {
  try {
    execSync('npx prisma migrate deploy', {
      env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
      stdio: 'pipe',
    });
  } catch (error) {
    const output = String((error as { stderr?: Buffer }).stderr ?? error);
    throw new Error(
      `Could not prepare the test database. Is it running? Try: docker compose up -d db\n${output}`,
      { cause: error },
    );
  }
}
