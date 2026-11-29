/**
 * 3.0.0 Smart forecast (docs/PLAN-3.0.md, Part 1): where this budget month is heading at the current pace.
 * Pure maths, no I/O: the server sends the raw numbers (GET /api/forecast), the money left comes from the
 * month summary. Amounts are integer minor units. Dates are plain YYYY-MM-DD, counted in UTC.
 *
 * Expected everyday spending for a day = a blend of this month's pace and the account's own history for that
 * weekday (last 3 budget months). The blend leans on history early in the month and on this month later
 * (day 5: 30/70, day 20: 80/20). Bills (recurring expenses still to come) are counted exactly, and are kept
 * out of the pace so they're never counted twice. Big one-off days (over 3× the usual day) are capped.
 */

export interface DayTotal { date: string; total: number }
export interface CatTotal { categoryId: number; total: number }
export interface Bill { date: string; amount: number; categoryId: number; description: string }

export interface ForecastInput {
  current: boolean;
  /** First and last day of the budget month, and today (inside it when `current`). */
  from: string;
  last: string;
  today: string;
  /** This month, up to today, without expenses added by recurring rules. */
  days: DayTotal[];
  categories: CatTotal[];
  /** The account's history before this month (up to 3 budget months), same exclusions. */
  history: { from: string | null; to: string; days: DayTotal[]; categories: CatTotal[] };
  /** Recurring expenses still to come this month (or due and waiting for Add). */
  bills: Bill[];
}

export interface CategoryOutlook {
  categoryId: number;
  /** Expected spending per day from tomorrow, and over the rest of the month. */
  perDay: number;
  remaining: number;
  /** Spending a quarter less per day in this category: the new per-day amount and the month's end result. */
  cutPerDay: number;
  cutLeft: number;
}

export interface Forecast {
  /** False when there isn't enough to go on (or the month isn't the current one): show nothing. */
  show: boolean;
  daysLeft: number;
  /** Expected everyday spending per remaining day (average) and in total. */
  perDay: number;
  everyday: number;
  billsTotal: number;
  billsCount: number;
  /** Money left at the end of the month at this pace (negative = short). */
  projectedLeft: number;
  /** The first day the money is expected to run out, or null if it lasts. */
  runOut: string | null;
  top: CategoryOutlook[];
  /** Phase B: every category's outlook (most first), for the pace notes on Budget. */
  outlook: CategoryOutlook[];
  /** How far through the budget month today is, 0..1 (today counted), for the pace marker. */
  elapsedShare: number;
}

const DAY = 86_400_000;
const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
/** Days from a to b, both included (0 when b is before a). */
export const daysBetween = (a: string, b: string) => Math.max(0, Math.round((ms(b) - ms(a)) / DAY) + 1);
const dow = (d: string) => new Date(ms(d)).getUTCDay();

/** How much of this month's own pace to trust, 0..1 (the rest comes from history). */
export function paceWeight(daysPassed: number, hasHistory: boolean): number {
  if (daysPassed < 1) return 0;
  if (!hasHistory) return 1;
  return Math.min(0.9, Math.max(0.2, 0.3 + ((daysPassed - 5) * 0.5) / 15));
}

/** Average spending per day this month, with one-off spikes (over 3× the median spending day) capped. */
export function steadyRate(days: DayTotal[], from: string, today: string): number {
  const passed = daysBetween(from, today);
  if (!passed) return 0;
  const totals = days.filter((d) => d.date >= from && d.date <= today).map((d) => d.total);
  const nonZero = totals.filter((x) => x > 0).sort((a, b) => a - b);
  let sum = totals.reduce((s, x) => s + x, 0);
  if (nonZero.length >= 3) {
    const median = nonZero[Math.floor(nonZero.length / 2)];
    sum = totals.reduce((s, x) => s + (x > 3 * median ? median : x), 0);
  }
  return sum / passed;
}

/** Average spending per weekday (0 = Sunday) over the history range; every weekday in the range counts. */
export function weekdayAverages(days: DayTotal[], from: string, to: string): number[] {
  const sums = [0, 0, 0, 0, 0, 0, 0];
  const count = [0, 0, 0, 0, 0, 0, 0];
  for (let t = ms(from); t <= ms(to); t += DAY) count[new Date(t).getUTCDay()] += 1;
  for (const d of days) if (d.date >= from && d.date <= to) sums[dow(d.date)] += d.total;
  return sums.map((s, i) => (count[i] ? s / count[i] : 0));
}

/** At least two weeks of history (before this month) is enough to lean on it. */
const MIN_HISTORY_DAYS = 14;
/** Without history, wait for this many days of the month, with spending on at least this many of them. */
const MIN_DAYS_THIS_MONTH = 5;
const MIN_SPENDING_DAYS = 3;

export function forecast(input: ForecastInput, moneyLeft: number): Forecast {
  const { from, last, today } = input;
  const daysPassed = input.current ? daysBetween(from, today) : 0;
  const daysLeft = input.current ? Math.max(0, daysBetween(today, last) - 1) : 0;
  const historyDays = input.history.from ? daysBetween(input.history.from, input.history.to) : 0;
  const hasHistory = historyDays >= MIN_HISTORY_DAYS;
  const spendingDays = input.days.filter((d) => d.date >= from && d.date <= today && d.total > 0).length;
  // Late in the month with nothing logged is not a forecast; it's a guess. Say nothing.
  const enoughThisMonth = daysPassed >= MIN_DAYS_THIS_MONTH && spendingDays >= MIN_SPENDING_DAYS;
  const show = input.current && daysLeft >= 1 && (hasHistory || enoughThisMonth);

  const w = paceWeight(daysPassed, hasHistory);
  const rate = steadyRate(input.days, from, today);
  const hist = hasHistory ? weekdayAverages(input.history.days, input.history.from!, input.history.to) : [0, 0, 0, 0, 0, 0, 0];
  const expectedOn = (d: string) => w * rate + (1 - w) * hist[dow(d)];

  const billsByDay = new Map<string, number>();
  let billsTotal = 0;
  for (const b of input.bills) {
    billsTotal += b.amount;
    // A bill already overdue (waiting for Add) counts on the first day left.
    const day = b.date > today ? b.date : iso(ms(today) + DAY);
    billsByDay.set(day, (billsByDay.get(day) ?? 0) + b.amount);
  }

  let everyday = 0;
  let balance = moneyLeft;
  let runOut: string | null = moneyLeft < 0 ? today : null;
  for (let i = 1; i <= daysLeft; i++) {
    const d = iso(ms(today) + i * DAY);
    const e = expectedOn(d);
    everyday += e;
    balance -= e + (billsByDay.get(d) ?? 0);
    if (runOut === null && balance < 0) runOut = d;
  }
  everyday = Math.round(everyday);
  const projectedLeft = moneyLeft - billsTotal - everyday;

  // Categories that move the result most: their expected spending over the rest of the month.
  const thisCat = new Map(input.categories.map((c) => [c.categoryId, c.total]));
  const histCat = new Map(input.history.categories.map((c) => [c.categoryId, c.total]));
  const ids = new Set([...thisCat.keys(), ...histCat.keys()]);
  const top: CategoryOutlook[] = [];
  for (const id of ids) {
    const now = daysPassed ? (thisCat.get(id) ?? 0) / daysPassed : 0;
    const before = hasHistory ? (histCat.get(id) ?? 0) / historyDays : 0;
    const perDay = w * now + (1 - w) * before;
    const remaining = Math.round(perDay * daysLeft);
    if (remaining <= 0) continue;
    const saved = Math.round(perDay * 0.25 * daysLeft);
    top.push({ categoryId: id, perDay: Math.round(perDay), remaining, cutPerDay: Math.round(perDay * 0.75), cutLeft: projectedLeft + saved });
  }
  top.sort((a, b) => b.remaining - a.remaining);

  return {
    show,
    daysLeft,
    perDay: daysLeft ? Math.round(everyday / daysLeft) : 0,
    everyday,
    billsTotal,
    billsCount: input.bills.length,
    projectedLeft,
    runOut,
    top: top.slice(0, 3),
    outlook: top,
    elapsedShare: input.current ? Math.min(1, daysPassed / Math.max(1, daysBetween(from, last))) : 0,
  };
}

/**
 * Phase B: where a category is heading this month. `overBy` > 0 means "on pace to go over by about that much"
 * (only said when it's at least 5% of the plan, and the category isn't already used up). `expectedShare` is how
 * much of the plan "should" be used by today, for the marker on its bar.
 */
export function categoryPace(
  row: { catId: number | null; planned: number; actual: number },
  f: Forecast | null,
): { expectedShare: number; overBy: number } | null {
  if (!f || !f.show || row.catId === null || row.planned <= 0) return null;
  const o = f.outlook.find((c) => c.categoryId === row.catId);
  const projected = row.actual + (o?.remaining ?? 0);
  const overBy = row.actual >= row.planned ? 0 : projected - row.planned;
  return { expectedShare: f.elapsedShare, overBy: overBy >= Math.max(1, row.planned * 0.05) ? overBy : 0 };
}
