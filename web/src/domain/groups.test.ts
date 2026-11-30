import { describe, expect, it } from 'vitest';
import { repeatsKey, settleUp, splitShares, unassigned } from './groups';

describe('3.2.0 repeating bills: repeatsKey', () => {
  it('says how often a bill repeats', () => {
    expect(repeatsKey({ every: 'month', day: 1 })).toEqual({ key: 'Every month on day {n}', vars: { n: 1 } });
    expect(repeatsKey({ every: 'month', day: 31 })).toEqual({ key: 'Every month on day {n} (or the last day)', vars: { n: 31 } });
    expect(repeatsKey({ every: 'week', day: 5 })).toEqual({ key: 'Every week on {day}', vars: { day: 'Friday' } });
  });
});

describe('splitShares (same rules as the server)', () => {
  it('always adds up to the amount', () => {
    expect(splitShares(1000, [1, 1, 1])).toEqual([334, 333, 333]);
    expect(splitShares(100, [2, 1])).toEqual([67, 33]);
    expect(splitShares(10, [1, 1, 1, 1])).toEqual([3, 3, 2, 2]);
    expect(splitShares(0, [1, 1])).toEqual([0, 0]);
    expect(splitShares(500, [])).toEqual([]);
  });
  it('unassigned shows what is left to give out in an exact split', () => {
    expect(unassigned(500, [200, 200])).toBe(100);
    expect(unassigned(500, [300, 300])).toBe(-100);
  });
});

describe('settleUp', () => {
  it('finds the fewest payments that clear everything', () => {
    // A is owed 300; B owes 220; C owes 80
    expect(settleUp([{ id: 1, balance: 300 }, { id: 2, balance: -220 }, { id: 3, balance: -80 }])).toEqual([
      { from: 2, to: 1, amount: 220 },
      { from: 3, to: 1, amount: 80 },
    ]);
    // Two creditors, two debtors
    expect(settleUp([{ id: 1, balance: 500 }, { id: 2, balance: 100 }, { id: 3, balance: -400 }, { id: 4, balance: -200 }])).toEqual([
      { from: 3, to: 1, amount: 400 },
      { from: 4, to: 1, amount: 100 },
      { from: 4, to: 2, amount: 100 },
    ]);
  });
  it('nothing to do when everyone is square', () => {
    expect(settleUp([{ id: 1, balance: 0 }, { id: 2, balance: 0 }])).toEqual([]);
  });
});
