/** 4.1.5 "Can I afford it?": what it says about one price, from this month's numbers. Money in minor units. */
export interface Wish {
  id: number;
  name: string;
  price: number;
  note: string;
  /** Think it over until this day (optional). */
  waitUntil: string | null;
  createdAt: string;
}

export type Afford =
  /** Fits in what's left this month; `after` is what would still be left. */
  | { kind: 'now'; after: number }
  /** Doesn't fit: `short` is what's missing; `months` at the monthly saving plan (null without a plan). */
  | { kind: 'later'; short: number; months: number | null };

export function canAfford(price: number, left: number, monthlySaving: number): Afford {
  if (left >= price) return { kind: 'now', after: left - price };
  const short = price - Math.max(0, left);
  return { kind: 'later', short, months: monthlySaving > 0 ? Math.ceil(short / monthlySaving) : null };
}

export type Verdict = Afford | /** Fits this month, but not with what is still planned in it: `short` is what the plans would miss. */ { kind: 'tight'; short: number };

/** 6.1.0: the same, with this month's upcoming plans (`planned`) kept aside first; `after` is what is left after both. */
export function judge(price: number, left: number, planned: number, monthlySaving: number): Verdict {
  const free = left - planned;
  if (price > left) return canAfford(price, left, monthlySaving);
  return price <= free ? { kind: 'now', after: free - price } : { kind: 'tight', short: price - Math.max(0, free) };
}

/** Still thinking it over on `today`? (The wait ends at the start of `waitUntil`.) */
export const waiting = (w: Wish, today: string) => !!w.waitUntil && w.waitUntil > today;

/** The think-it-over choices, in days (0 = no wait). */
export const WAIT_CHOICES = [0, 1, 3, 7, 30] as const;

/** `today` plus `days`, as YYYY-MM-DD (local calendar days). */
export function plusDays(today: string, days: number) {
  const [y, m, d] = today.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}
