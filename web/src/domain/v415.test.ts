import { describe, expect, it } from 'vitest';
import { goalByDate, type Goal } from './calc';
import { canAfford, judge, plusDays, waiting, type Wish } from './wishes';

const goal = (targetDate: string | null, target = 120_000): Goal => ({ id: 1, name: 'Trip', target, start: 0, monthly: 0, sort: 0, targetDate });

describe('goalByDate', () => {
  it('splits what is left over the months up to the date', () => {
    // From December 2026, by 1 April 2027: December, January, February, March.
    expect(goalByDate(goal('2027-04-01'), 0, '2026-12')).toEqual({ months: 4, perMonth: 30_000, late: false });
    // By 20 April: April counts too.
    expect(goalByDate(goal('2027-04-20'), 0, '2026-12')).toEqual({ months: 5, perMonth: 24_000, late: false });
  });
  it('rounds each month up to whole units and counts what is saved', () => {
    expect(goalByDate(goal('2027-01-01', 100_050), 50, '2026-12')!.perMonth).toBe(100_000);
    expect(goalByDate(goal('2027-03-01', 100_000), 0, '2026-12')!.perMonth).toBe(33_400);
  });
  it('follows the budget month start day', () => {
    // Months start on the 25th: 10 January is still in the December budget month.
    expect(goalByDate(goal('2027-01-10'), 0, '2026-12', 25)!.months).toBe(1);
  });
  it('is late past the date while money is still missing, and nothing without a date', () => {
    expect(goalByDate(goal('2026-11-15'), 20_000, '2026-12')).toEqual({ months: 0, perMonth: 100_000, late: true });
    expect(goalByDate(goal('2026-11-15'), 120_000, '2026-12')).toEqual({ months: 0, perMonth: 0, late: false });
    expect(goalByDate(goal(null), 0, '2026-12')).toBeNull();
  });
});

describe('canAfford', () => {
  it('fits now, or says what is missing and how many months of saving', () => {
    expect(canAfford(50_000, 80_000, 0)).toEqual({ kind: 'now', after: 30_000 });
    expect(canAfford(50_000, 20_000, 10_000)).toEqual({ kind: 'later', short: 30_000, months: 3 });
    expect(canAfford(50_000, -5_000, 0)).toEqual({ kind: 'later', short: 50_000, months: null });
  });
  it('6.1.0: keeps what is planned this month aside', () => {
    expect(judge(50_000, 80_000, 0, 0)).toEqual({ kind: 'now', after: 30_000 });
    expect(judge(50_000, 80_000, 30_000, 0)).toEqual({ kind: 'now', after: 0 });
    expect(judge(50_000, 80_000, 40_000, 0)).toEqual({ kind: 'tight', short: 10_000 });
    // Plans already need more than is left: all of the price is missing for them
    expect(judge(50_000, 80_000, 90_000, 0)).toEqual({ kind: 'tight', short: 50_000 });
    expect(judge(90_000, 80_000, 40_000, 10_000)).toEqual({ kind: 'later', short: 10_000, months: 1 });
    expect(judge(1, -500, 0, 0)).toEqual({ kind: 'later', short: 1, months: null });
  });
  it('knows when the wait is over', () => {
    const w: Wish = { id: 1, name: 'Bike', price: 1, note: '', waitUntil: '2026-12-10', createdAt: '' };
    expect(waiting(w, '2026-12-09')).toBe(true);
    expect(waiting(w, '2026-12-10')).toBe(false);
    expect(waiting({ ...w, waitUntil: null }, '2026-12-09')).toBe(false);
    expect(plusDays('2026-12-30', 3)).toBe('2027-01-02');
  });
});
