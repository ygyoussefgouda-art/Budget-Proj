/**
 * 3.0.0 Smart forecast (docs/PLAN-3.0.md, Part 1): the raw numbers behind "at this pace…". The maths itself is
 * in web/src/domain/forecast.ts (pure and unit-tested); this only gathers the account's own data:
 *   - this budget month's spending per day and per category, up to today;
 *   - the same for up to 3 earlier budget months (the history the forecast leans on early in a month);
 *   - recurring expenses still to come this month (or due and waiting for Add).
 * Expenses added by a recurring rule are left out of the per-day numbers: they are bills, counted once as bills.
 * Everything is scoped to the signed-in account. Cheap read: relies on the global per-network limit.
 */
import { Router } from 'express';
import type { Db, Row } from './db.js';
import { addDays, isoOf, localToday, monthlyDates, parts } from './dates.js';
import { ah } from './http.js';
import { handledDates } from './recurring.js';
import { monthStr } from './validation.js';

/** First and last day of budget month `month` when months start on `startDay` (1..28). */
export function budgetMonth(month: string, startDay: number) {
  const [y, m] = parts(`${month}-01`);
  const from = isoOf(y, m, startDay);
  const next = m === 12 ? isoOf(y + 1, 1, startDay) : isoOf(y, m + 1, startDay);
  return { from, last: addDays(next, -1) };
}
const shiftMonth = (month: string, n: number) => {
  const [y, m] = parts(`${month}-01`);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};

/** Spending outside recurring rules, grouped by `by`, between two dates (inclusive). */
const NOT_A_BILL = 'NOT EXISTS (SELECT 1 FROM recurring_occurrences o WHERE o.expense_id = e.id)';

/**
 * 6.1.10: everyday spending of user $1 (table alias `e`) between two date parameters: no recurring bills, and none
 * logged by hand either (the same words and category, once a month in 3+ months, within 10%). One rent used to make its
 * weekday "the day you spend the most". Looks back 3 more months, so a short range knows its bills too.
 */
export const everyday = (from: string, to: string) => `${NOT_A_BILL} AND (e.category_id, lower(btrim(e.description))) NOT IN (
  SELECT b.category_id, lower(btrim(b.description)) FROM expenses b
  WHERE b.user_id = $1 AND b.date >= ${from}::date - 93 AND b.date <= ${to}::date AND btrim(b.description) <> ''
  GROUP BY 1, 2
  HAVING COUNT(*) >= 3 AND COUNT(*) = COUNT(DISTINCT to_char(b.date, 'YYYY-MM')) AND MAX(b.amount) <= MIN(b.amount) * 1.1)`;

export function forecastRoutes(db: Db): Router {
  const r = Router();

  r.get(
    '/forecast',
    ah(async (req, res) => {
      const u = req.user!.id;
      const month = monthStr.parse(req.query.month);
      const today = localToday(req);
      const { from, last } = budgetMonth(month, req.user!.monthStartDay);
      const current = today >= from && today <= last;
      const historyFrom = budgetMonth(shiftMonth(month, -3), req.user!.monthStartDay).from;
      const historyTo = addDays(from, -1);
      if (!current) {
        res.json({ current, from, last, today, days: [], categories: [], history: { from: null, to: historyTo, days: [], categories: [] }, bills: [] });
        return;
      }

      const daily = (a: string, b: string) =>
        db.query(
          `SELECT to_char(date, 'YYYY-MM-DD') AS date, SUM(amount)::bigint AS total FROM expenses e
           WHERE user_id = $1 AND date >= $2::date AND date <= $3::date AND ${NOT_A_BILL} GROUP BY 1 ORDER BY 1`,
          [u, a, b],
        );
      const perCategory = (a: string, b: string) =>
        db.query(
          `SELECT category_id AS "categoryId", SUM(amount)::bigint AS total FROM expenses e
           WHERE user_id = $1 AND date >= $2::date AND date <= $3::date AND ${NOT_A_BILL} GROUP BY 1`,
          [u, a, b],
        );
      // History only counts from the account's first expense: a new account doesn't have 3 empty months.
      const first = (await db.query('SELECT to_char(MIN(date), \'YYYY-MM-DD\') AS d FROM expenses WHERE user_id = $1', [u])).rows[0].d as
        | string
        | null;
      const hFrom = first && first <= historyTo ? (first > historyFrom ? first : historyFrom) : null;

      const [days, categories, hDays, hCategories, rules] = await Promise.all([
        daily(from, today),
        perCategory(from, today),
        hFrom ? daily(hFrom, historyTo) : Promise.resolve({ rows: [] as Row[] }),
        hFrom ? perCategory(hFrom, historyTo) : Promise.resolve({ rows: [] as Row[] }),
        db.query('SELECT * FROM recurring_rules WHERE user_id = $1 AND NOT paused', [u]),
      ]);

      // Bills: every date of each active rule left this month that isn't handled yet (overdue ones included).
      const handled = await handledDates(db, rules.rows.map((x) => x.id));
      const bills = [];
      for (const rule of rules.rows) {
        for (const date of monthlyDates(rule.day_of_month, rule.start_date, rule.end_date, from, last)) {
          if (handled.get(rule.id)?.has(date)) continue;
          if (rule.auto_add && date <= today) continue; // added automatically already (it's in the expenses)
          bills.push({ date, amount: Number(rule.amount), categoryId: rule.category_id, description: rule.description });
        }
      }

      const num = (rows: Row[]) => rows.map((x) => ({ ...x, total: Number(x.total) }));
      res.json({
        current,
        from,
        last,
        today,
        days: num(days.rows),
        categories: num(categories.rows),
        history: { from: hFrom, to: historyTo, days: num(hDays.rows), categories: num(hCategories.rows) },
        bills: bills.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
      });
    }),
  );

  /**
   * 3.0.0 Phase B, Reports → Patterns: three facts from the account's own spending (no AI, nothing leaves).
   *   - weekends (Friday + Saturday, the Egyptian weekend) vs weekdays, per day, over up to 3 months + this one;
   *   - repeating payments not set up as recurring: same category and description in 3+ of the last 4 calendar
   *     months, amounts within 10% of each other;
   *   - this budget month so far vs the same number of days at the start of the last 3 budget months.
   * Expenses added by recurring rules are left out everywhere (they're already known bills).
   */
  r.get(
    '/patterns',
    ah(async (req, res) => {
      const u = req.user!.id;
      const sd = req.user!.monthStartDay;
      const today = localToday(req);
      let ym = today.slice(0, 7);
      if (today < budgetMonth(ym, sd).from) ym = shiftMonth(ym, -1);
      const { from } = budgetMonth(ym, sd);
      const daysSoFar = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
      const first = (await db.query('SELECT to_char(MIN(date), \'YYYY-MM-DD\') AS d FROM expenses WHERE user_id = $1', [u])).rows[0].d as
        | string
        | null;
      if (!first) {
        res.json({ weekend: null, repeating: [], month: null });
        return;
      }

      // Weekends vs weekdays: every day in the range counts, spending or not.
      const rangeFrom = [budgetMonth(shiftMonth(ym, -3), sd).from, first].sort()[1];
      const byDow = await db.query(
        `SELECT EXTRACT(DOW FROM date)::int AS dow, SUM(amount)::bigint AS total FROM expenses e
         WHERE user_id = $1 AND date >= $2::date AND date <= $3::date AND ${everyday('$2', '$3')} GROUP BY 1`,
        [u, rangeFrom, today],
      );
      const totals = new Map<number, number>(byDow.rows.map((x) => [x.dow as number, Number(x.total)]));
      const count = [0, 0, 0, 0, 0, 0, 0];
      for (let d = Date.parse(`${rangeFrom}T00:00:00Z`), end = Date.parse(`${today}T00:00:00Z`); d <= end; d += 86_400_000) {
        count[new Date(d).getUTCDay()] += 1;
      }
      const sum = (dows: number[], f: (d: number) => number) => dows.reduce((s, d) => s + f(d), 0);
      const wkEnd = [5, 6];
      const wkDay = [0, 1, 2, 3, 4];
      const days = count.reduce((s, x) => s + x, 0);
      const weekend = {
        days,
        weekendPerDay: Math.round(sum(wkEnd, (d) => totals.get(d) ?? 0) / Math.max(1, sum(wkEnd, (d) => count[d]))),
        weekdayPerDay: Math.round(sum(wkDay, (d) => totals.get(d) ?? 0) / Math.max(1, sum(wkDay, (d) => count[d]))),
      };

      // Repeating payments (calendar months, so a payday shift doesn't split one bill into two months).
      const repFrom = `${shiftMonth(today.slice(0, 7), -3)}-01`;
      const rep = await db.query(
        `SELECT e.category_id AS "categoryId",
                (array_agg(e.description ORDER BY e.date DESC))[1] AS description,
                (array_agg(e.amount ORDER BY e.date DESC))[1]::bigint AS amount,
                EXTRACT(DAY FROM MAX(e.date))::int AS day,
                COUNT(DISTINCT to_char(e.date, 'YYYY-MM'))::int AS months
         FROM expenses e
         WHERE e.user_id = $1 AND e.date >= $2::date AND e.date <= $3::date AND btrim(e.description) <> '' AND ${NOT_A_BILL}
           AND NOT EXISTS (SELECT 1 FROM recurring_rules r WHERE r.user_id = e.user_id AND r.category_id = e.category_id
                           AND lower(btrim(r.description)) = lower(btrim(e.description)))
         GROUP BY e.category_id, lower(btrim(e.description))
         HAVING COUNT(DISTINCT to_char(e.date, 'YYYY-MM')) >= 3 AND MAX(e.amount) <= MIN(e.amount) * 1.1
         ORDER BY 3 DESC LIMIT 5`,
        [u, repFrom, today],
      );

      // This month so far vs the same stretch of the last 3 budget months (only months the account had).
      // A past month counts only if the account had spending by the end of that stretch.
      const stretches = [1, 2, 3].map((i) => budgetMonth(shiftMonth(ym, -i), sd).from).filter((f) => addDays(f, daysSoFar - 1) >= first);
      const spentBetween = async (a: string, b: string) =>
        Number(
          (
            await db.query(
              `SELECT COALESCE(SUM(amount), 0)::bigint AS s FROM expenses e WHERE user_id = $1 AND date >= $2::date AND date <= $3::date AND ${NOT_A_BILL}`,
              [u, a, b],
            )
          ).rows[0].s,
        );
      const past = await Promise.all(stretches.map((f) => spentBetween(f, addDays(f, daysSoFar - 1))));
      const month = past.length
        ? { daysSoFar, thisSoFar: await spentBetween(from, today), usualSoFar: Math.round(past.reduce((s, x) => s + x, 0) / past.length), months: past.length }
        : null;

      res.json({
        weekend,
        repeating: rep.rows.map((x) => ({ ...x, amount: Number(x.amount) })),
        month,
      });
    }),
  );

  return r;
}
