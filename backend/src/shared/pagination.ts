import { AppError } from './errors.js';

/** STUB (red commit): no logic yet, so the tests fail on their assertions instead of a missing import. */
export class InvalidPaginationError extends AppError {
  constructor(message = 'stub') {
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

/** Reads `page` and `limit` from a query string, falling back to the defaults. No validation yet. */
export function parsePagination(query: { page?: unknown; limit?: unknown }): Pagination {
  const page = query.page === undefined ? DEFAULT_PAGE : Number(query.page);
  const limit = query.limit === undefined ? DEFAULT_LIMIT : Number(query.limit);
  return { page, limit, offset: (page - 1) * limit };
}
