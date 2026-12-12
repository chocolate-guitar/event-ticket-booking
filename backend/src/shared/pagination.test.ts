import { describe, expect, it } from 'vitest';
import { parsePagination } from './pagination.js';

describe('parsePagination defaults', () => {
  it('uses page 1 and limit 10 when neither is given', () => {
    expect(parsePagination({})).toEqual({ page: 1, limit: 10, offset: 0 });
  });
});
