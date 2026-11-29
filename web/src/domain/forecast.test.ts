import { describe, expect, it } from 'vitest';
import { categoryPace, daysBetween, forecast, paceWeight, steadyRate, weekdayAverages, type ForecastInput } from './forecast';

/** A month from 1 to 30 Nov 2026, "today" given; amounts in minor units (100 = 1 EGP). */
const base = (over: Partial<ForecastInput> = {}): ForecastInput => ({
  current: true,
  from: '2026-11-01',
  last: '2026-11-30',
  today: '2026-11-10',
  days: [],
  categories: [],
  history: { from: null, to: '2026-10-31', days: [], categories: [] },
  bills: [],
  ...over,
});
/** Every day from `from` to `to` at `amount`. */
const everyDay = (from: string, to: string, amount: number) => {
  const out = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) {
    out.push({ date: new Date(t).toISOString().slice(0, 10), total: amount });
  }
  return out;
};

describe('forecast helpers', () => {
  it('counts days inclusively and never below zero', () => {
    expect(daysBetween('2026-11-01', '2026-11-30')).toBe(30);
    expect(daysBetween('2026-11-10', '2026-11-10')).toBe(1);
    expect(daysBetween('2026-11-10', '2026-11-09')).toBe(0);
  });

  it('leans on history early in the month and on this month later', () => {
    expect(paceWeight(0, true)).toBe(0);
    expect(paceWeight(5, true)).toBeCloseTo(0.3);
    expect(paceWeight(20, true)).toBeCloseTo(0.8);
    expect(paceWeight(29, true)).toBe(0.9);
    expect(paceWeight(3, false)).toBe(1); // nothing else to lean on
  });

  it('caps a one-off spike so a single big purchase does not set the pace', () => {
    const days = [...everyDay('2026-11-01', '2026-11-09', 10_000), { date: '2026-11-10', total: 500_000 }];
    // 9 days of 100 EGP and one 5,000 EGP day: the spike counts as an ordinary day
    expect(steadyRate(days, '2026-11-01', '2026-11-10')).toBe(10_000);
  });

  it('averages each weekday over every such day in the range, spending or not', () => {
    // 7–20 Nov 2026 has two of each weekday; only the two Saturdays had spending (300 EGP each)
    const avg = weekdayAverages([{ date: '2026-11-07', total: 30_000 }, { date: '2026-11-14', total: 30_000 }], '2026-11-07', '2026-11-20');
    expect(avg[6]).toBe(30_000); // Saturday
    expect(avg[1]).toBe(0); // Monday
  });
});

describe('forecast', () => {
  it('says nothing in the first days of a new account (no history, under 5 days)', () => {
    const f = forecast(base({ today: '2026-11-03', days: everyDay('2026-11-01', '2026-11-03', 10_000) }), 500_000);
    expect(f.show).toBe(false);
  });

  it('says nothing late in the month when almost nothing was logged and there is no history', () => {
    // Day 29 with spending on only 2 days: too little to go on
    const f = forecast(base({ today: '2026-11-29', days: [{ date: '2026-11-03', total: 5_000 }, { date: '2026-11-20', total: 9_000 }] }), 500_000);
    expect(f.show).toBe(false);
    expect(forecast(base({ today: '2026-11-29' }), 500_000).show).toBe(false); // nothing logged at all
  });

  it('projects the month end from this month alone when there is no history', () => {
    // 10 days at 100 EGP; 20 days left; 3,000 EGP left now
    const f = forecast(base({ days: everyDay('2026-11-01', '2026-11-10', 10_000) }), 300_000);
    expect(f.show).toBe(true);
    expect(f.daysLeft).toBe(20);
    expect(f.perDay).toBe(10_000);
    expect(f.everyday).toBe(200_000);
    expect(f.projectedLeft).toBe(100_000);
    expect(f.runOut).toBeNull();
  });

  it('finds the day the money runs out', () => {
    // 1,000 EGP left, 100 EGP a day from the 11th: exactly 0 after the 20th, so it runs out on the 21st
    const f = forecast(base({ days: everyDay('2026-11-01', '2026-11-10', 10_000) }), 100_000);
    expect(f.projectedLeft).toBe(-100_000);
    expect(f.runOut).toBe('2026-11-21');
  });

  it('counts bills exactly once, on their day', () => {
    const f = forecast(
      base({
        days: everyDay('2026-11-01', '2026-11-10', 10_000),
        bills: [{ date: '2026-11-15', amount: 50_000, categoryId: 3, description: 'Internet' }],
      }),
      300_000,
    );
    expect(f.billsTotal).toBe(50_000);
    expect(f.billsCount).toBe(1);
    expect(f.projectedLeft).toBe(300_000 - 50_000 - 200_000);
  });

  it('blends in the same weekday from history early in the month', () => {
    // History: 50 EGP every day of October. This month so far (5 days): 150 EGP a day.
    const f = forecast(
      base({
        today: '2026-11-05',
        days: everyDay('2026-11-01', '2026-11-05', 15_000),
        history: { from: '2026-10-01', to: '2026-10-31', days: everyDay('2026-10-01', '2026-10-31', 5_000), categories: [] },
      }),
      1_000_000,
    );
    // day 5: 30% this month (150) + 70% history (50) = 80 EGP a day
    expect(f.perDay).toBe(8_000);
    expect(f.show).toBe(true);
  });

  it('shows from day one when there is enough history', () => {
    const f = forecast(
      base({ today: '2026-11-02', history: { from: '2026-10-01', to: '2026-10-31', days: everyDay('2026-10-01', '2026-10-31', 5_000), categories: [] } }),
      1_000_000,
    );
    expect(f.show).toBe(true);
  });

  it('is silent for a month that is not the current one, or on its last day', () => {
    expect(forecast(base({ current: false }), 100_000).show).toBe(false);
    expect(forecast(base({ today: '2026-11-30', days: everyDay('2026-11-01', '2026-11-30', 100) }), 100_000).show).toBe(false);
  });

  it('names the categories that move the result most, with what a quarter less would leave', () => {
    const f = forecast(
      base({
        days: everyDay('2026-11-01', '2026-11-10', 10_000),
        categories: [
          { categoryId: 1, total: 80_000 }, // Food: 80 EGP a day
          { categoryId: 2, total: 20_000 }, // Transport: 20 EGP a day
        ],
      }),
      300_000,
    );
    expect(f.top.map((c) => c.categoryId)).toEqual([1, 2]);
    expect(f.top[0]).toMatchObject({ perDay: 8_000, remaining: 160_000, cutPerDay: 6_000 });
    expect(f.top[0].cutLeft).toBe(f.projectedLeft + 40_000);
  });
});

describe('categoryPace (Phase B)', () => {
  // Day 10 of 30; Food has spent 800 EGP so far at 80 EGP a day: 1,600 more expected by the 30th
  const f = forecast(
    base({ days: everyDay('2026-11-01', '2026-11-10', 10_000), categories: [{ categoryId: 1, total: 80_000 }] }),
    300_000,
  );

  it('marks how much of the plan should be used by today', () => {
    expect(categoryPace({ catId: 1, planned: 300_000, actual: 80_000 }, f)!.expectedShare).toBeCloseTo(10 / 30);
  });

  it('says a category is on pace to go over, and by about how much', () => {
    // 800 spent + 1,600 expected = 2,400 against a plan of 1,500: about 900 over
    expect(categoryPace({ catId: 1, planned: 150_000, actual: 80_000 }, f)!.overBy).toBe(90_000);
  });

  it('stays quiet when the category is on track, already used up, or the gap is under 5% of the plan', () => {
    expect(categoryPace({ catId: 1, planned: 300_000, actual: 80_000 }, f)!.overBy).toBe(0); // 2,400 of 3,000
    expect(categoryPace({ catId: 1, planned: 70_000, actual: 80_000 }, f)!.overBy).toBe(0); // already over: the alert says so
    expect(categoryPace({ catId: 1, planned: 235_000, actual: 80_000 }, f)!.overBy).toBe(0); // 50 over a 2,350 plan (2%)
  });

  it('has nothing to say without a forecast, a plan, or a category', () => {
    expect(categoryPace({ catId: 1, planned: 100_000, actual: 0 }, null)).toBeNull();
    expect(categoryPace({ catId: 1, planned: 0, actual: 0 }, f)).toBeNull();
    expect(categoryPace({ catId: null, planned: 100_000, actual: 0 }, f)).toBeNull();
  });
});
