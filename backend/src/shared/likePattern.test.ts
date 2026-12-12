import { describe, expect, it } from 'vitest';
import { escapeLikePattern } from './likePattern.js';

describe('escapeLikePattern', () => {
  it.each([
    ['a percent sign', '100%', String.raw`100\%`],
    ['an underscore', 'Hall_A', String.raw`Hall\_A`],
    ['a backslash', String.raw`C:\temp`, String.raw`C:\\temp`],
    ['every special character in a row', '%_\\', '\\%\\_\\\\'],
    ['several of the same kind', '%%__', String.raw`\%\%\_\_`],
  ])('puts a backslash before %s', (_label, input, expected) => {
    expect(escapeLikePattern(input)).toBe(expected);
  });

  it('escapes a backslash that already stands before a percent sign, so it cannot escape it', () => {
    // The text is \% : a literal backslash then a literal percent. Both must be escaped.
    expect(escapeLikePattern(String.raw`\%`)).toBe(String.raw`\\\%`);
  });

  it.each([
    ['plain text', 'Summer Jazz'],
    ['an empty string', ''],
    ['text with accents and symbols', 'Café #1 - 50 (live) *'],
  ])('leaves %s unchanged', (_label, input) => {
    expect(escapeLikePattern(input)).toBe(input);
  });
});
