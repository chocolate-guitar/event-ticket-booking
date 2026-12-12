import { describe, expect, it } from 'vitest';
import { fromMinorUnits, InvalidMoneyError, toMinorUnits } from './money.js';

describe('toMinorUnits', () => {
  // Several of these are the classic float traps: 0.29 * 100 is 28.999999999999996 and
  // 4.35 * 100 is 434.99999999999994, so a multiply-and-round shortcut gets them wrong.
  it.each([
    [19.99, 1999],
    [0.29, 29],
    [4.35, 435],
    [1.15, 115],
    [0.07, 7],
    [0.1, 10],
    [5.5, 550],
    [5, 500],
    [0, 0],
  ])('converts the price %s to %s minor units', (price, minor) => {
    expect(toMinorUnits(price)).toBe(minor);
  });
});

describe('toMinorUnits rejection', () => {
  // Half a cent cannot be stored, so a third decimal place is refused, not rounded.
  // 0.1 + 0.2 is 0.30000000000000004 in floating point: its text has 17 decimals.
  it.each([
    ['1.005', 1.005],
    ['12.345', 12.345],
    ['0.1 + 0.2', 0.1 + 0.2],
  ])('rejects %s because it has more than 2 decimal places', (_label, price) => {
    expect(() => toMinorUnits(price)).toThrow(InvalidMoneyError);
  });
});

describe('toMinorUnits negatives', () => {
  it.each([-1, -0.5, -0.01, -19.99])('rejects the negative price %s', (price) => {
    expect(() => toMinorUnits(price)).toThrow(InvalidMoneyError);
  });
});

describe('toMinorUnits non-finite numbers and exponent notation', () => {
  // String(1e21) is "1e+21" and String(1e-7) is "1e-7": numbers that look fine but are not plain decimals.
  it.each([
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['-Infinity', Number.NEGATIVE_INFINITY],
    ['1e21', 1e21],
    ['1e-7', 1e-7],
  ])('rejects %s', (_label, price) => {
    expect(() => toMinorUnits(price)).toThrow(InvalidMoneyError);
  });
});

describe('toMinorUnits non-number input', () => {
  // The API takes JSON numbers only. Several of these print like a valid price ("19.99", "5"),
  // so they only fail if the type itself is checked.
  it.each([
    ['the string "19.99"', '19.99'],
    ['the string "0"', '0'],
    ['null', null],
    ['undefined', undefined],
    ['true', true],
    ['an empty object', {}],
    ['the array [5]', [5]],
  ])('rejects %s', (_label, value) => {
    expect(() => toMinorUnits(value)).toThrow(InvalidMoneyError);
  });
});

describe('toMinorUnits maximum', () => {
  it('accepts exactly the sanity maximum of 1,000,000.00', () => {
    expect(toMinorUnits(1_000_000)).toBe(100_000_000);
  });

  it.each([1_000_000.01, 1_000_001, 99_999_999])('rejects %s, above the maximum', (price) => {
    expect(() => toMinorUnits(price)).toThrow(InvalidMoneyError);
  });
});

describe('fromMinorUnits', () => {
  it.each([
    [1999, 19.99],
    [29, 0.29],
    [5, 0.05],
    [550, 5.5],
    [100, 1],
    [100_000_000, 1_000_000],
    [0, 0],
  ])('converts %s minor units to the price %s', (minor, price) => {
    expect(fromMinorUnits(minor)).toBe(price);
  });
});

describe('money round trip', () => {
  // The same assertion for every amount: converting to a decimal and back must return the amount.
  // toMinorUnits throws if the decimal ever printed with more than 2 places, so this also proves the
  // API never returns a price like 19.990000000000002.
  const expectRoundTrip = (minor: number) => {
    expect(toMinorUnits(fromMinorUnits(minor))).toBe(minor);
  };

  it('returns the same amount for every amount up to 100.00', () => {
    for (let minor = 0; minor <= 10_000; minor++) {
      expectRoundTrip(minor);
    }
  });

  // Checking all 1,000,000 amounts took about 1.6 s here, too slow for a shared CI runner (it timed
  // out at 5 s there). A step of 997, a prime, walks the range with every last digit and every
  // position in the hundreds, so it is a deterministic spread, not a sample that changes between runs.
  it('returns the same amount for a deterministic spread of the amounts from 100.00 up to 10,000.00', () => {
    for (let minor = 10_000; minor <= 1_000_000; minor += 997) {
      expectRoundTrip(minor);
    }
  });

  it.each([
    9_999, 10_000, 10_001, 99_999, 100_000, 100_001, 999_999, 1_000_000,
    // The cents that are most often wrong in binary floating point.
    29, 57, 58, 1_999, 100_029, 999_957,
  ])('returns the same amount at the boundary value %s', expectRoundTrip);
});
