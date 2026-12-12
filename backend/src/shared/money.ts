import { AppError } from './errors.js';

/** STUB (red commit): no logic yet, so the tests fail on their assertions instead of a missing import. */
export class InvalidMoneyError extends AppError {
  constructor() {
    super(400, 'VALIDATION_ERROR', 'Invalid price');
  }
}

/** STUB: always returns 0. */
export function toMinorUnits(_price: unknown): number {
  return 0;
}

/** STUB: always returns 0. */
export function fromMinorUnits(_minor: number): number {
  return 0;
}
