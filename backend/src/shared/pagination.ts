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

/** STUB: always returns zeros. */
export function parsePagination(_query: { page?: unknown; limit?: unknown }): Pagination {
  return { page: 0, limit: 0, offset: 0 };
}
