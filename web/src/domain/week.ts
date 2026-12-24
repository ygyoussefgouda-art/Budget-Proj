/** 6.0.0: the seven glasses on Expenses (components/WeekGlasses.tsx): the last seven days, each filled by what was spent. */

/** The `n` days that end with `end` (YYYY-MM-DD), oldest first. */
export function lastDays(end: string, n = 7): string[] {
  const [y, m, d] = end.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - 1, d - (n - 1 - i))).toISOString().slice(0, 10));
}

/** Each day's total and how full its glass is: the biggest day is full, the others are measured against it. */
export function dayLevels(days: string[], items: { date: string; amount: number }[]) {
  const totals = days.map((day) => items.reduce((sum, x) => (x.date === day ? sum + x.amount : sum), 0));
  const most = Math.max(...totals, 0);
  return days.map((day, i) => ({ day, total: totals[i], level: most > 0 ? totals[i] / most : 0 }));
}
