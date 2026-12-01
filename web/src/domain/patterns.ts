/** 3.0.0 Phase B, Reports → Patterns: which of the server's facts are worth saying (docs/PLAN-3.0.md). */

export interface Patterns {
  weekend: { days: number; weekendPerDay: number; weekdayPerDay: number } | null;
  repeating: { categoryId: number; description: string; amount: number; day: number; months: number }[];
  month: { daysSoFar: number; thisSoFar: number; usualSoFar: number; months: number } | null;
}

/** Weekends are worth a line when they differ from weekdays by 20%+ over at least 4 weeks. */
export function weekendFact(w: Patterns['weekend']): { more: boolean } | null {
  if (!w || w.days < 28) return null;
  const hi = Math.max(w.weekendPerDay, w.weekdayPerDay);
  const lo = Math.min(w.weekendPerDay, w.weekdayPerDay);
  if (hi <= 0 || (lo > 0 && hi / lo < 1.2)) return null;
  return { more: w.weekendPerDay > w.weekdayPerDay };
}

/**
 * This month vs usual is worth a line when it's 10%+ off (and there is something to compare). 3.6.9 (critique):
 * not in the first week, and not before anything is spent: "100% less than usual (0 so far)" on day 1 said
 * nothing true, right next to the month's real totals.
 */
export function monthFact(m: Patterns['month']): { pct: number } | null {
  if (!m || m.usualSoFar <= 0 || m.thisSoFar <= 0 || m.daysSoFar < 7) return null;
  const pct = Math.round(((m.thisSoFar - m.usualSoFar) / m.usualSoFar) * 100);
  return Math.abs(pct) >= 10 ? { pct } : null;
}
