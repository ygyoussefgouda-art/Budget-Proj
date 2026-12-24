import { describe, expect, it } from 'vitest';
import { planSteps } from './plans';
import { riverLayout, streamPath, streams } from './river';

const cat = (catId: number, actual: number) => ({ catId, name: `c${catId}`, actual });

describe('the river', () => {
  it('splits a month into its biggest categories, the rest, savings, loans and what is left', () => {
    const s = streams({ rows: [cat(1, 200), cat(2, 600), cat(3, 90), cat(4, 50), cat(5, 25), { catId: null, name: 'Savings', actual: 400 }], netSaved: 400, repaid: 150, income: 1800, moneyLeft: 285 });
    expect(s.map((x) => [x.kind, x.amount])).toEqual([['category', 600], ['category', 200], ['category', 90], ['rest', 75], ['saved', 400], ['repaid', 150], ['left', 285]]);
    expect(s.reduce((sum, x) => sum + x.amount, 0)).toBe(1800);
  });

  it('names a fourth category instead of hiding it alone', () => {
    const s = streams({ rows: [cat(1, 4), cat(2, 3), cat(3, 2), cat(4, 1)], netSaved: 0, repaid: 0, income: 0, moneyLeft: -10 });
    expect(s.map((x) => x.name)).toEqual(['c1', 'c2', 'c3', 'c4']);
  });

  it('leaves out what is not there: overspent, or money taken out of savings', () => {
    expect(streams({ rows: [cat(1, 120)], netSaved: -20, repaid: 0, income: 100, moneyLeft: 0 }).map((x) => x.kind)).toEqual(['category']);
    expect(streams({ rows: [], netSaved: 0, repaid: 0, income: 0, moneyLeft: 0 })).toEqual([]);
  });

  it('gives every stream room for its words and keeps them in order', () => {
    const { height, streams: s } = riverLayout([6000, 2088, 939, 1, 4200, 1500, 2515]);
    for (let i = 1; i < s.length; i++) {
      expect(s[i].from).toBeCloseTo(s[i - 1].from + s[i - 1].h, 5);
      expect(s[i].to + s[i].h / 2 - (s[i - 1].to + s[i - 1].h / 2)).toBeGreaterThanOrEqual(42);
    }
    expect(s[3].h).toBeGreaterThan(1); // still visible
    const last = s[s.length - 1];
    expect(last.to + last.h).toBeLessThanOrEqual(height + 0.001);
    expect(s[0].from).toBeGreaterThanOrEqual(0);
    expect(riverLayout([]).height).toBe(0);
    expect(streamPath({ from: 0, to: 10, h: 20 }, 100)).toBe('M0 0C50 0 50 10 100 10V30C50 30 50 20 0 20Z');
  });
});

describe('what will be left', () => {
  it('drops after each planned day, two plans on one day together', () => {
    expect(planSteps(2515, [{ date: '2026-12-30', amount: 900 }, { date: '2026-12-27', amount: 400 }, { date: '2026-12-27', amount: 50 }])).toEqual([
      { date: '2026-12-27', left: 2065 },
      { date: '2026-12-30', left: 1165 },
    ]);
    expect(planSteps(100, [{ date: '2026-12-30', amount: 150 }])[0].left).toBe(-50);
  });
});
