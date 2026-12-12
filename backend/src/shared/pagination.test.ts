import { describe, expect, it } from 'vitest';
import { InvalidPaginationError, parsePagination } from './pagination.js';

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

describe('parsePagination rejects values that are not whole numbers of at least 1', () => {
  it.each([
    ['page', '0'],
    ['page', '-1'],
    ['page', 'abc'],
    ['page', '1.5'],
    ['page', ''],
    ['limit', '0'],
    ['limit', '-5'],
    ['limit', 'abc'],
    ['limit', '2.5'],
    ['limit', ''],
  ])('rejects %s=%j and names the parameter in the message', (name, value) => {
    const attempt = () => parsePagination({ [name]: value });

    expect(attempt).toThrow(InvalidPaginationError);
    expect(attempt).toThrow(new RegExp(name));
  });
});

describe('parsePagination limit ceiling', () => {
  it('accepts a limit of exactly 100 and a limit of exactly 1', () => {
    expect(parsePagination({ limit: '100' }).limit).toBe(100);
    expect(parsePagination({ limit: '1' }).limit).toBe(1);
  });

  it.each(['101', '1000', '100000'])('rejects limit=%s, above the maximum of 100', (value) => {
    const attempt = () => parsePagination({ limit: value });

    expect(attempt).toThrow(InvalidPaginationError);
    expect(attempt).toThrow(/limit/);
  });

  it('does not cap page: a large page is fine', () => {
    expect(parsePagination({ page: '500', limit: '100' }).offset).toBe(49_900);
  });
});

describe('parsePagination only accepts plain digits', () => {
  // Number() is lenient: it reads " 2", "1e1", "0x10" and "+2" as numbers, and even ["3"] as 3.
  // Query strings should be digits and nothing else.
  it.each([
    ['page', ' 2'],
    ['page', '2 '],
    ['page', '1e1'],
    ['page', '0x10'],
    ['page', '+2'],
    ['page', ['3']],
    ['page', ['1', '2']],
    ['limit', '1e1'],
    ['limit', '+5'],
    ['limit', ['5']],
    ['limit', { a: '5' }],
  ])('rejects %s=%j', (name, value) => {
    const attempt = () => parsePagination({ [name]: value });

    expect(attempt).toThrow(InvalidPaginationError);
    expect(attempt).toThrow(new RegExp(name));
  });
});

describe('parsePagination offset overflow', () => {
  it('rejects a page so large that the offset is no longer an exactly representable integer', () => {
    const attempt = () => parsePagination({ page: '9007199254740991', limit: '100' });

    expect(attempt).toThrow(InvalidPaginationError);
    expect(attempt).toThrow(/page/);
  });

  it('accepts the largest page whose offset is still exact', () => {
    const lastExactPage = Math.floor(Number.MAX_SAFE_INTEGER / 100);
    expect(parsePagination({ page: String(lastExactPage), limit: '100' }).page).toBe(lastExactPage);
  });
});
