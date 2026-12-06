import { describe, expect, it } from 'vitest';
import { bestAndToughest, monthLeft, worthReviewing, yearCards, yearToReview, type YearMonth, type YearReviewData } from './yearReview';
import { parseSignedMoney } from './money';

const m = (month: string, income: number, spent: number, extra: Partial<YearMonth> = {}): YearMonth => ({
  month,
  hasBudget: true,
  income,
  spent,
  saved: 0,
  repaid: 0,
  ...extra,
});

const base = (over: Partial<YearReviewData> = {}): YearReviewData => ({
  year: 2026,
  from: '2026-01-01',
  last: '2026-12-31',
  months: [],
  totals: { income: 0, spent: 0, saved: 0, repaid: 0 },
  trackedMonths: 0,
  expenseCount: 0,
  topCategories: [],
  biggestExpense: null,
  busiestWeekday: null,
  goalsReached: [],
  ...over,
});

describe('bestAndToughest', () => {
  it('picks the month with most left and the one with least, among tracked months only', () => {
    const months = [
      m('2026-01', 1000, 900),
      m('2026-02', 1000, 200, { saved: 100 }), // 700 left: best
      m('2026-03', 1000, 1300), // -300: toughest
      m('2026-04', 0, 0), // nothing in it
      m('2026-05', 5000, 0, { hasBudget: false }), // no budget: not compared
    ];
    expect(monthLeft(months[1])).toBe(700);
    const r = bestAndToughest(months)!;
    expect(r.best.month).toBe('2026-02');
    expect(r.toughest.month).toBe('2026-03');
  });

  it('leaves out the month in progress', () => {
    const months = [m('2026-10', 1000, 900), m('2026-11', 1000, 500), m('2026-12', 1000, 0)];
    expect(bestAndToughest(months, '2026-12')!.best.month).toBe('2026-11');
    expect(bestAndToughest(months.slice(1), '2026-12')).toBeNull(); // only one month has ended
  });

  it('needs two different tracked months', () => {
    expect(bestAndToughest([m('2026-01', 1000, 100)])).toBeNull();
    expect(bestAndToughest([m('2026-01', 1000, 100), m('2026-02', 1000, 100)])).toBeNull(); // a tie: same month twice
  });
});

describe('yearCards', () => {
  it('always has intro and outro, and skips cards with nothing to say', () => {
    expect(yearCards(base())).toEqual(['intro', 'outro']);
  });

  it('shows every card when the year has it all', () => {
    const r = base({
      months: [m('2026-01', 1000, 900), m('2026-02', 1000, 200)],
      totals: { income: 2000, spent: 1100, saved: 0, repaid: 0 },
      topCategories: [{ categoryId: 1, name: 'Food', icon: null, color: null, amount: 1100 }],
      goalsReached: [{ id: 1, name: 'Laptop', target: 500, date: '2026-02-01' }],
      biggestExpense: { description: 'Rent', category: 'Home', amount: 800, date: '2026-01-02' },
    });
    expect(yearCards(r)).toEqual(['intro', 'spent', 'categories', 'months', 'saved', 'biggest', 'outro']);
  });
});

describe('when it opens by itself', () => {
  it('only in January, for the year that ended', () => {
    expect(yearToReview('2027-01-03')).toBe(2026);
    expect(yearToReview('2027-01-31')).toBe(2026);
    expect(yearToReview('2026-12-31')).toBeNull();
    expect(yearToReview('2027-02-01')).toBeNull();
  });

  it('only when at least two months had something in them', () => {
    expect(worthReviewing({ trackedMonths: 1 })).toBe(false);
    expect(worthReviewing({ trackedMonths: 2 })).toBe(true);
  });
});

describe('parseSignedMoney (account balances can be below zero)', () => {
  it('reads a leading minus', () => {
    expect(parseSignedMoney('250.5')).toBe(25050);
    expect(parseSignedMoney('-250')).toBe(-25000);
    expect(parseSignedMoney('−1,000')).toBe(-100000);
    expect(parseSignedMoney('')).toBeNull();
    expect(parseSignedMoney('-')).toBeNull();
  });
});
