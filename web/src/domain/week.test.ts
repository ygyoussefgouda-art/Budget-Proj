import { describe, expect, it } from 'vitest';
import { dayLevels, lastDays } from './week';

describe('the seven glasses on Expenses', () => {
  it('counts back seven days, across a month and a year', () => {
    expect(lastDays('2027-01-03')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  });

  it('fills the biggest day and measures the others against it', () => {
    const days = lastDays('2026-12-24', 3);
    const items = [
      { date: '2026-12-22', amount: 3000 },
      { date: '2026-12-24', amount: 9000 },
      { date: '2026-12-24', amount: 3000 },
      { date: '2026-11-01', amount: 99900 }, // outside the week
    ];
    expect(dayLevels(days, items)).toEqual([
      { day: '2026-12-22', total: 3000, level: 0.25 },
      { day: '2026-12-23', total: 0, level: 0 },
      { day: '2026-12-24', total: 12000, level: 1 },
    ]);
  });

  it('leaves every glass empty when nothing was spent', () => {
    expect(dayLevels(lastDays('2026-12-24'), []).every((d) => d.level === 0 && d.total === 0)).toBe(true);
  });
});
