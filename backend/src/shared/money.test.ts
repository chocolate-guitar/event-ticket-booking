import { describe, expect, it } from 'vitest';
import { InvalidMoneyError, toMinorUnits } from './money.js';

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
