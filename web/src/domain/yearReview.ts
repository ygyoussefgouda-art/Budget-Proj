/**
 * 4.0.0 Year in review (owner: tap-through cards, once in January, any time from Reports).
 * Pure helpers: the shape of GET /api/reports/year-review, the best and toughest month, and which cards to show
 * (a card with nothing to say is left out).
 */
export interface YearMonth { month: string; hasBudget: boolean; income: number; spent: number; saved: number; repaid: number }
export interface YearReviewData {
  year: number;
  from: string;
  last: string;
  months: YearMonth[];
  totals: { income: number; spent: number; saved: number; repaid: number };
  trackedMonths: number;
  expenseCount: number;
  topCategories: { categoryId: number; name: string; icon: string | null; color: string | null; amount: number }[];
  biggestExpense: { description: string; category: string; amount: number; date: string } | null;
  busiestWeekday: { dow: number; total: number } | null;
  goalsReached: { id: number; name: string; target: number; date: string }[];
}

export type YearCard = 'intro' | 'spent' | 'categories' | 'months' | 'saved' | 'biggest' | 'outro';

/** What was left of a month: income minus spending, savings and repayments. */
export const monthLeft = (m: YearMonth) => m.income - m.spent - m.saved - m.repaid;

/** A month worth comparing: it had a budget and something came in or went out. */
const tracked = (m: YearMonth) => m.hasBudget && (m.income > 0 || m.spent > 0);

/**
 * Best month (most left) and toughest month (least left) among tracked months that have ended (months from
 * `current`, the budget month in progress, on are left out). Needs two such months, and the two must differ; ties go
 * to the earlier month.
 */
export function bestAndToughest(months: YearMonth[], current?: string): { best: YearMonth; toughest: YearMonth } | null {
  const list = months.filter((m) => tracked(m) && (!current || m.month < current));
  if (list.length < 2) return null;
  let best = list[0];
  let toughest = list[0];
  for (const m of list) {
    if (monthLeft(m) > monthLeft(best)) best = m;
    if (monthLeft(m) < monthLeft(toughest)) toughest = m;
  }
  return best === toughest ? null : { best, toughest };
}

/** The cards to show, in order. Intro and outro always; the rest only when they have something to say. */
export function yearCards(r: YearReviewData, current?: string): YearCard[] {
  const cards: YearCard[] = ['intro'];
  if (r.totals.spent > 0) cards.push('spent');
  if (r.topCategories.length > 0) cards.push('categories');
  if (bestAndToughest(r.months, current)) cards.push('months');
  if (r.totals.saved > 0 || r.goalsReached.length > 0) cards.push('saved');
  if (r.biggestExpense) cards.push('biggest');
  cards.push('outro');
  return cards;
}

/** Whether the year is worth opening by itself in January: at least two months with something in them. */
export const worthReviewing = (r: Pick<YearReviewData, 'trackedMonths'>) => r.trackedMonths >= 2;

/**
 * The year to offer by itself: last year, but only during January (by the phone's date), else null.
 * `today` is 'YYYY-MM-DD'.
 */
export function yearToReview(today: string): number | null {
  return today.slice(5, 7) === '01' ? Number(today.slice(0, 4)) - 1 : null;
}
