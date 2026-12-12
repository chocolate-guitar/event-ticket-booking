/**
 * The one place that decides which database the automated tests use.
 * Defaults to the `event_booking_test` database from docker-compose.yml.
 */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://postgres:postgres@localhost:5433/event_booking_test';

if (!new URL(TEST_DATABASE_URL).pathname.endsWith('_test')) {
  // Safety net: tests truncate tables, so they must never point at a dev or production database.
  throw new Error(`Refusing to use "${TEST_DATABASE_URL}": the database name must end in _test.`);
}
