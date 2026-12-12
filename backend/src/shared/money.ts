import { AppError } from './errors.js';

/** Thrown for any price the API must refuse. It maps to 400 like other validation failures. */
export class InvalidMoneyError extends AppError {
  constructor() {
    super(400, 'VALIDATION_ERROR', 'Invalid price');
  }
}

const MINOR_UNITS_PER_MAJOR = 100;
const MAX_DECIMAL_PLACES = 2;

/**
 * Converts a decimal price to integer minor units (cents) without ever multiplying a float by 100.
 * It reads the number's shortest round-trip text ("0.29") and combines the whole and fractional
 * digits with integer arithmetic, because 0.29 * 100 is 28.999999999999996.
 */
export function toMinorUnits(price: unknown): number {
  const [whole = '0', fraction = ''] = String(price).split('.');
  if (fraction.length > MAX_DECIMAL_PLACES) {
    throw new InvalidMoneyError();
  }
  return Number(whole) * MINOR_UNITS_PER_MAJOR + Number(fraction.padEnd(2, '0'));
}

/** STUB: always returns 0. */
export function fromMinorUnits(_minor: number): number {
  return 0;
}
