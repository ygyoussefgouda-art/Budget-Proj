import { describe, expect, it } from 'vitest';
import { monthFact, weekendFact } from './patterns';

describe('weekendFact', () => {
  it('needs 4 weeks of data and a 20% difference', () => {
    expect(weekendFact(null)).toBeNull();
    expect(weekendFact({ days: 20, weekendPerDay: 500, weekdayPerDay: 100 })).toBeNull();
    expect(weekendFact({ days: 60, weekendPerDay: 110, weekdayPerDay: 100 })).toBeNull();
    expect(weekendFact({ days: 60, weekendPerDay: 130, weekdayPerDay: 100 })).toEqual({ more: true });
    expect(weekendFact({ days: 60, weekendPerDay: 70, weekdayPerDay: 100 })).toEqual({ more: false });
  });
  it('says nothing when nothing was spent, and handles a side with no spending', () => {
    expect(weekendFact({ days: 60, weekendPerDay: 0, weekdayPerDay: 0 })).toBeNull();
    expect(weekendFact({ days: 60, weekendPerDay: 0, weekdayPerDay: 100 })).toEqual({ more: false });
  });
});

describe('monthFact', () => {
  it('speaks up at 10% or more either way', () => {
    expect(monthFact(null)).toBeNull();
    expect(monthFact({ daysSoFar: 10, thisSoFar: 105, usualSoFar: 100, months: 3 })).toBeNull();
    expect(monthFact({ daysSoFar: 10, thisSoFar: 125, usualSoFar: 100, months: 3 })).toEqual({ pct: 25 });
    expect(monthFact({ daysSoFar: 10, thisSoFar: 80, usualSoFar: 100, months: 3 })).toEqual({ pct: -20 });
    expect(monthFact({ daysSoFar: 10, thisSoFar: 80, usualSoFar: 0, months: 3 })).toBeNull();
    // 3.6.9: nothing spent yet, or the first week: too early to say "less than usual"
    expect(monthFact({ daysSoFar: 10, thisSoFar: 0, usualSoFar: 100, months: 3 })).toBeNull();
    expect(monthFact({ daysSoFar: 3, thisSoFar: 50, usualSoFar: 100, months: 3 })).toBeNull();
  });
});
