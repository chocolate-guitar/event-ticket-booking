/**
 * The only place that reads process.env. Kept deliberately small for now;
 * startup validation of every variable is added in the hardening phase.
 */
/** A fixed-window limit: at most `max` requests per client in each `windowMs` milliseconds. */
export interface RateLimitConfig {
  windowMs: number;
  max: number;
}

export interface AppConfig {
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  /** How long a login token stays valid. */
  jwtExpiresInSeconds: number;
  /** bcrypt work factor: higher is slower and harder to brute-force. */
  bcryptRounds: number;
  /** The one browser origin allowed to call the API: where the frontend is served from. */
  corsOrigin: string;
  /** The limit on /api/auth. Absent means no limit (tests run that way). */
  authRateLimit?: RateLimitConfig;
}

/** Thrown at startup when the environment is unusable. The message says what to fix. */
export class ConfigError extends Error {}

/** The Vite dev server's address, so local development works without any setting. */
const DEFAULT_CORS_ORIGIN = 'http://localhost:5173';

/** 20 requests per 15 minutes per client: roomy for people, slow for password guessing. */
const DEFAULT_AUTH_RATE_LIMIT: RateLimitConfig = { windowMs: 15 * 60 * 1000, max: 20 };

const DEFAULT_BCRYPT_ROUNDS = 10;
/** bcrypt's minimum cost: hashing is about 60x faster than at 10, which keeps the test suite quick. */
const TEST_BCRYPT_ROUNDS = 4;

/** A short HMAC secret can be brute-forced, so refuse to start with one. */
const MIN_JWT_SECRET_LENGTH = 32;

/** The one place the database URL is read, shared by the server and the seed script. */
export function loadDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  return env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5433/event_booking';
}

/** The one place the bcrypt cost is decided: cheap under NODE_ENV=test, strong everywhere else. */
export function loadBcryptRounds(env: NodeJS.ProcessEnv = process.env): number {
  return env.NODE_ENV === 'test' ? TEST_BCRYPT_ROUNDS : DEFAULT_BCRYPT_ROUNDS;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  if (!env.JWT_SECRET) {
    throw new ConfigError('JWT_SECRET is required. Generate one with: openssl rand -hex 32');
  }
  if (env.JWT_SECRET.length < MIN_JWT_SECRET_LENGTH) {
    throw new ConfigError(
      `JWT_SECRET must be at least ${MIN_JWT_SECRET_LENGTH} characters (got ${env.JWT_SECRET.length}).`,
    );
  }
  return {
    port: Number(env.PORT ?? 3000),
    jwtSecret: env.JWT_SECRET,
    jwtExpiresInSeconds: 60 * 60,
    bcryptRounds: loadBcryptRounds(env),
    databaseUrl: loadDatabaseUrl(env),
    corsOrigin: env.CORS_ORIGIN ?? DEFAULT_CORS_ORIGIN,
    // Under NODE_ENV=test there is no limit, the same switch as the cheap bcrypt cost, so a test
    // that logs in many times is never throttled. The rate-limit test turns it on explicitly.
    ...(env.NODE_ENV === 'test'
      ? {}
      : {
          authRateLimit: {
            windowMs: Number(env.AUTH_RATE_LIMIT_WINDOW_MS ?? DEFAULT_AUTH_RATE_LIMIT.windowMs),
            max: Number(env.AUTH_RATE_LIMIT_MAX ?? DEFAULT_AUTH_RATE_LIMIT.max),
          },
        }),
  };
}
