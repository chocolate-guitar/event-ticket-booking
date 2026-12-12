import { describe, expect, it } from 'vitest';
import { parsePagination } from './pagination.js';

describe('parsePagination defaults', () => {
  it('uses page 1 and limit 10 when neither is given', () => {
    expect(parsePagination({})).toEqual({ page: 1, limit: 10, offset: 0 });
  });
});

describe('parsePagination explicit values', () => {
  it('reads page and limit from the query strings and computes the offset', () => {
    expect(parsePagination({ page: '3', limit: '25' })).toEqual({ page: 3, limit: 25, offset: 50 });
  });

  it('uses the default for whichever of page or limit is missing', () => {
    expect(parsePagination({ page: '2' })).toEqual({ page: 2, limit: 10, offset: 10 });
    expect(parsePagination({ limit: '5' })).toEqual({ page: 1, limit: 5, offset: 0 });
  });
});
