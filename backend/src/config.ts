/**
 * The only place that reads process.env. Kept deliberately small for now;
 * startup validation of every variable is added in the hardening phase.
 */
export interface AppConfig {
  port: number;
  databaseUrl: string;
}

/** Thrown at startup when the environment is unusable. The message says what to fix. */
export class ConfigError extends Error {}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  if (!env.JWT_SECRET) {
    throw new ConfigError('JWT_SECRET is required. Generate one with: openssl rand -hex 32');
  }
  return {
    port: Number(env.PORT ?? 3000),
    databaseUrl: env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5433/event_booking',
  };
}
