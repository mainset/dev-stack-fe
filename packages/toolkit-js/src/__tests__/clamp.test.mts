import { describe, expect, it } from '@mainset/cli/test';

import { clamp } from '../clamp.mjs';

describe('clamp', () => {
  it.each([
    [5, 5],
    [-1, 0],
    [11, 10],
    [0, 0],
    [10, 10],
  ])('keeps %d between 0 and 10: %d', (value, expected) => {
    expect(clamp(value, 0, 10)).toBe(expected);
  });
});
