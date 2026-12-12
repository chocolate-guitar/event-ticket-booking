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

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;

/** Reads `page` and `limit` from a query string, falling back to the defaults. */
export function parsePagination(query: { page?: unknown; limit?: unknown }): Pagination {
  const page = readWholeNumber('page', query.page, DEFAULT_PAGE);
  const limit = readWholeNumber('limit', query.limit, DEFAULT_LIMIT);
  return { page, limit, offset: (page - 1) * limit };
}

function readWholeNumber(name: string, raw: unknown, fallback: number): number {
  if (raw === undefined) {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new InvalidPaginationError(`${name} must be a whole number of at least 1`);
  }
  return value;
}
