import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

describe('loadConfig: JWT_SECRET', () => {
  it('fails to start with a clear message when JWT_SECRET is not set', () => {
    expect(() => loadConfig({})).toThrow(/JWT_SECRET is required/);
  });

  it('fails to start when JWT_SECRET is shorter than 32 characters', () => {
    expect(() => loadConfig({ JWT_SECRET: 'a'.repeat(31) })).toThrow(
      /JWT_SECRET must be at least 32 characters/,
    );
  });
});

describe('loadConfig: other settings', () => {
  const env = { JWT_SECRET: 'a'.repeat(32) };

  it('accepts a 32-character JWT_SECRET and applies the defaults', () => {
    const config = loadConfig(env);

    expect(config.port).toBe(3000);
    expect(config.databaseUrl).toBe('postgresql://postgres:postgres@localhost:5433/event_booking');
  });

  it('hashes passwords with bcrypt cost 10 by default', () => {
    expect(loadConfig(env).bcryptRounds).toBe(10);
  });

  it('uses the cheapest sensible bcrypt cost (4) when NODE_ENV is test', () => {
    expect(loadConfig({ ...env, NODE_ENV: 'test' }).bcryptRounds).toBe(4);
  });

  it.each(['production', 'development', ''])('keeps cost 10 when NODE_ENV is %j', (nodeEnv) => {
    expect(loadConfig({ ...env, NODE_ENV: nodeEnv }).bcryptRounds).toBe(10);
  });

  it('reads PORT and DATABASE_URL from the environment', () => {
    const config = loadConfig({
      ...env,
      PORT: '4100',
      DATABASE_URL: 'postgresql://u:p@db.internal:5432/custom',
    });

    expect(config.port).toBe(4100);
    expect(config.databaseUrl).toBe('postgresql://u:p@db.internal:5432/custom');
  });
});

describe('loadConfig: CORS origin', () => {
  const env = { JWT_SECRET: 'a'.repeat(32) };

  it('allows the Vite dev server (http://localhost:5173) by default', () => {
    expect(loadConfig(env)).toMatchObject({ corsOrigin: 'http://localhost:5173' });
  });

  it('reads the frontend origin from CORS_ORIGIN', () => {
    const config = loadConfig({ ...env, CORS_ORIGIN: 'https://tickets.example.com' });

    expect(config).toMatchObject({ corsOrigin: 'https://tickets.example.com' });
  });
});

describe('loadConfig: auth rate limit', () => {
  const env = { JWT_SECRET: 'a'.repeat(32) };

  it('allows 20 requests per 15 minutes by default', () => {
    expect(loadConfig(env)).toMatchObject({ authRateLimit: { windowMs: 15 * 60 * 1000, max: 20 } });
  });

  it('reads the budget and window from AUTH_RATE_LIMIT_MAX and AUTH_RATE_LIMIT_WINDOW_MS', () => {
    const config = loadConfig({
      ...env,
      AUTH_RATE_LIMIT_MAX: '5',
      AUTH_RATE_LIMIT_WINDOW_MS: '60000',
    });

    expect(config).toMatchObject({ authRateLimit: { windowMs: 60_000, max: 5 } });
  });

  it('has no limit under NODE_ENV=test, so tests are never throttled (decision 12)', () => {
    expect(loadConfig({ ...env, NODE_ENV: 'test' }).authRateLimit).toBeUndefined();
  });

  it('keeps the limit under NODE_ENV=production', () => {
    expect(loadConfig({ ...env, NODE_ENV: 'production' }).authRateLimit).toBeDefined();
  });
});
