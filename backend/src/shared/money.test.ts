import { describe, expect, it } from 'vitest';
import { toMinorUnits } from './money.js';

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
