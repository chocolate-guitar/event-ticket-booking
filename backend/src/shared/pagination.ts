import { AppError } from './errors.js';

/** Thrown for a bad `page` or `limit`. It maps to 400 like other validation failures. */
export class InvalidPaginationError extends AppError {
  constructor(message: string) {
    super(400, 'VALIDATION_ERROR', message);
  }
}

export interface Pagination {
  page: number;
  limit: number;
  /** How many rows to skip: (page - 1) * limit. */
  offset: number;
}

/** Query values must be plain digits: Number() would also accept " 2", "1e1", "0x10" and ["3"]. */
const PLAIN_DIGITS = /^\d+$/;
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
/** One response never carries more than this many rows, however many the client asks for. */
const MAX_LIMIT = 100;

/** Reads `page` and `limit` from a query string, falling back to the defaults. */
export function parsePagination(query: { page?: unknown; limit?: unknown }): Pagination {
  const page = readWholeNumber('page', query.page, DEFAULT_PAGE);
  const limit = readWholeNumber('limit', query.limit, DEFAULT_LIMIT, MAX_LIMIT);
  const offset = (page - 1) * limit;
  // Beyond 2^53 a JS number cannot hold the offset exactly, so the database would skip the wrong rows.
  if (!Number.isSafeInteger(offset)) {
    throw new InvalidPaginationError('page is too large');
  }
  return { page, limit, offset };
}

function readWholeNumber(
  name: string,
  raw: unknown,
  fallback: number,
  max = Number.POSITIVE_INFINITY,
): number {
  if (raw === undefined) {
    return fallback;
  }
  const value = typeof raw === 'string' && PLAIN_DIGITS.test(raw) ? Number(raw) : Number.NaN;
  if (!Number.isInteger(value) || value < 1 || value > max) {
    const range = max === Number.POSITIVE_INFINITY ? 'at least 1' : `between 1 and ${max}`;
    throw new InvalidPaginationError(`${name} must be a whole number ${range}`);
  }
  return value;
}
