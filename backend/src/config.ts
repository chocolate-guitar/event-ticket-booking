/**
 * The only place that reads process.env. Kept deliberately small for now;
 * startup validation of every variable is added in the hardening phase.
 */
export interface AppConfig {
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  /** How long a login token stays valid. */
  jwtExpiresInSeconds: number;
  /** bcrypt work factor: higher is slower and harder to brute-force. */
  bcryptRounds: number;
}

/** Thrown at startup when the environment is unusable. The message says what to fix. */
export class ConfigError extends Error {}

/** A short HMAC secret can be brute-forced, so refuse to start with one. */
const MIN_JWT_SECRET_LENGTH = 32;

/** The one place the database URL is read, shared by the server and the seed script. */
export function loadDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  return env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5433/event_booking';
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
    bcryptRounds: 10,
    databaseUrl: loadDatabaseUrl(env),
  };
}
