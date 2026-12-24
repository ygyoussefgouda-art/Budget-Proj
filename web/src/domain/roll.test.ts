import { describe, expect, it } from 'vitest';
import { bareNumber, digitsOf, rollRun, sizeOf } from './roll';

describe('rolling digits', () => {
  it('passes every digit on the way, in the direction the amount moves', () => {
    expect(rollRun(7, 2, true)).toEqual([7, 6, 5, 4, 3]);
    expect(rollRun(2, 7, false)).toEqual([2, 3, 4, 5, 6]);
    expect(rollRun(0, 8, true)).toEqual([0, 9]);
    expect(rollRun(9, 1, false)).toEqual([9, 0]);
    expect(rollRun(4, 4, true)).toEqual([]);
  });
  it('drops the direction marks an Arabic amount carries', () => {
    expect(bareNumber('\u20676,570')).toBe('6,570');
    expect(bareNumber('\u200e\u2212500')).toBe('\u2212500');
  });
  it('lines amounts up by place and compares their size', () => {
    expect(digitsOf('10,050')).toEqual([0, 5, 0, 0, 1]);
    expect(digitsOf('—')).toEqual([]);
    expect(sizeOf('9,950.50')).toBeLessThan(sizeOf('10,050'));
  });
});
