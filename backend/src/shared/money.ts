import { AppError } from './errors.js';

/** Thrown for any price the API must refuse. It maps to 400 like other validation failures. */
export class InvalidMoneyError extends AppError {
  constructor() {
    super(
      400,
      'VALIDATION_ERROR',
      'Price must be a number from 0 to 1,000,000.00 with at most 2 decimal places',
    );
  }
}

const MINOR_UNITS_PER_MAJOR = 100;
/** A sanity ceiling of 1,000,000.00, so a typo like 19999999 cannot become an event price. */
const MAX_MINOR_UNITS = 1_000_000 * MINOR_UNITS_PER_MAJOR;
/**
 * Digits, optionally a point and one or two more digits. Anchored on the number's own text, so a
 * sign, exponent ("1e21"), "NaN" or a third decimal place all fail the match.
 */
const PRICE_FORMAT = /^\d+(\.\d{1,2})?$/;

/**
 * Converts a decimal price to integer minor units (cents) without ever multiplying a float by 100.
 * It reads the number's shortest round-trip text ("0.29") and combines the whole and fractional
 * digits with integer arithmetic, because 0.29 * 100 is 28.999999999999996.
 */
export function toMinorUnits(price: unknown): number {
  // Check the type first: the string "19.99" and the array [19.99] print like a valid price.
  if (typeof price !== 'number') {
    throw new InvalidMoneyError();
  }
  const text = String(price);
  if (!PRICE_FORMAT.test(text)) {
    throw new InvalidMoneyError();
  }
  const [whole = '0', fraction = ''] = text.split('.');
  const minor = Number(whole) * MINOR_UNITS_PER_MAJOR + Number(fraction.padEnd(2, '0'));
  if (minor > MAX_MINOR_UNITS) {
    throw new InvalidMoneyError();
  }
  return minor;
}

/** Converts stored integer minor units (cents) to the decimal price the API returns. */
export function fromMinorUnits(minor: number): number {
  return minor / MINOR_UNITS_PER_MAJOR;
}
