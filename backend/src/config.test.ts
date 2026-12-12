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
