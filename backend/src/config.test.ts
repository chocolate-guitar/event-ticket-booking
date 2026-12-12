import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

describe('loadConfig: JWT_SECRET', () => {
  it('fails to start with a clear message when JWT_SECRET is not set', () => {
    expect(() => loadConfig({})).toThrow(/JWT_SECRET is required/);
  });
});
