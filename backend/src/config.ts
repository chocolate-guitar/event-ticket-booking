/**
 * The only place that reads process.env. Kept deliberately small for now;
 * startup validation of every variable is added in the hardening phase.
 */
export interface AppConfig {
  port: number;
  databaseUrl: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return {
    port: Number(env.PORT ?? 3000),
    databaseUrl: env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5433/event_booking',
  };
}
