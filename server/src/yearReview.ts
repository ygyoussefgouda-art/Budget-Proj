/**
 * 4.0.0 Year in review (owner: tap-through cards, opens by itself once in January, any time from Reports).
 * One request gathers the whole year: per-month totals (the same numbers as Reports → Year overview), top
 * categories, the biggest single expense, the busiest weekday and the savings goals reached that year.
 * A "year" is the twelve budget months January … December (with the user's month start day).
 */
import type { Queryable } from './db.js';
import { everyday } from './forecast.js';
import { inMonth } from './repo.js';

/** Twelve budget months of year `y` with income, spending, savings and repayments (Reports → Year overview). */
export async function yearMonths(q: Queryable, u: number, y: number, startDay: number) {
  const rows = await q.query(
    `WITH m AS (SELECT to_char(make_date($2::int, g, 1), 'YYYY-MM') AS month FROM generate_series(1, 12) g)
     SELECT m.month,
       (mb.month IS NOT NULL) AS has_budget,
       COALESCE(mb.income, 0)
         + (SELECT COALESCE(SUM(amount), 0) FROM incomes WHERE user_id = $1 AND ${inMonth('date', 'm.month', '$3')}) AS income,
       (SELECT COALESCE(SUM(amount), 0) FROM expenses WHERE user_id = $1 AND ${inMonth('date', 'm.month', '$3')}) AS spent,
       (SELECT COALESCE(SUM(CASE WHEN type = 'deposit' THEN amount ELSE -amount END), 0)
          FROM goal_entries WHERE user_id = $1 AND ${inMonth('date', 'm.month', '$3')}) AS saved,
       (SELECT COALESCE(SUM(amount), 0) FROM loan_entries
          WHERE user_id = $1 AND direction = 'borrowed' AND kind = 'repayment' AND ${inMonth('date', 'm.month', '$3')}) AS repaid
     FROM m LEFT JOIN month_budgets mb ON mb.user_id = $1 AND mb.month = m.month
     ORDER BY m.month`,
    [u, y, startDay],
  );
  return rows.rows.map((x) => ({
    month: x.month as string,
    hasBudget: x.has_budget as boolean,
    income: Number(x.income),
    spent: Number(x.spent),
    saved: Number(x.saved),
    repaid: Number(x.repaid),
  }));
}

const pad = (n: number) => String(n).padStart(2, '0');

/** First and last day of year `y` in budget months (January's start … the day before next January's start). */
export function yearRange(y: number, startDay: number) {
  const from = `${y}-01-${pad(startDay)}`;
  const next = new Date(Date.UTC(y + 1, 0, startDay - 1));
  return { from, last: next.toISOString().slice(0, 10) };
}

export async function yearReview(q: Queryable, u: number, y: number, startDay: number) {
  const { from, last } = yearRange(y, startDay);
  const range = [u, from, last];
  const [months, cats, biggest, count, weekdays, goals] = await Promise.all([
    yearMonths(q, u, y, startDay),
    q.query(
      `SELECT c.id, c.name, c.icon, c.color, SUM(e.amount) AS amount
       FROM expenses e JOIN categories c ON c.id = e.category_id
       WHERE e.user_id = $1 AND e.date >= $2::date AND e.date <= $3::date
       GROUP BY c.id ORDER BY amount DESC, c.id LIMIT 5`,
      range,
    ),
    q.query(
      `SELECT e.description, e.amount, e.date, c.name AS category
       FROM expenses e JOIN categories c ON c.id = e.category_id
       WHERE e.user_id = $1 AND e.date >= $2::date AND e.date <= $3::date
       ORDER BY e.amount DESC, e.date, e.id LIMIT 1`,
      range,
    ),
    q.query(`SELECT COUNT(*)::int AS n FROM expenses WHERE user_id = $1 AND date >= $2::date AND date <= $3::date`, range),
    q.query(
      `SELECT EXTRACT(DOW FROM date)::int AS dow, SUM(amount) AS total
       FROM expenses e WHERE user_id = $1 AND date >= $2::date AND date <= $3::date AND ${everyday('$2', '$3')}
       GROUP BY 1 ORDER BY total DESC, dow LIMIT 1`,
      range,
    ),
    q.query(
      `SELECT g.id, g.name, g.target, g.start_balance,
         COALESCE(json_agg(json_build_object('date', e.date, 'amount', CASE WHEN e.type = 'deposit' THEN e.amount ELSE -e.amount END)
           ORDER BY e.date, e.id) FILTER (WHERE e.id IS NOT NULL), '[]'::json) AS entries
       FROM goals g LEFT JOIN goal_entries e ON e.goal_id = g.id
       WHERE g.user_id = $1 GROUP BY g.id ORDER BY g.sort, g.id`,
      [u],
    ),
  ]);

  // A goal counts when its balance first reached the target inside this year (not one that started full).
  const goalsReached: { id: number; name: string; target: number; date: string }[] = [];
  for (const g of goals.rows) {
    let bal = Number(g.start_balance);
    if (bal >= Number(g.target)) continue;
    for (const e of g.entries as { date: string; amount: number }[]) {
      bal += Number(e.amount);
      if (bal >= Number(g.target)) {
        if (e.date >= from && e.date <= last) goalsReached.push({ id: g.id, name: g.name, target: Number(g.target), date: e.date });
        break;
      }
    }
  }

  const totals = months.reduce(
    (t, m) => ({ income: t.income + m.income, spent: t.spent + m.spent, saved: t.saved + m.saved, repaid: t.repaid + m.repaid }),
    { income: 0, spent: 0, saved: 0, repaid: 0 },
  );
  const b = biggest.rows[0];
  const w = weekdays.rows[0];
  return {
    year: y,
    from,
    last,
    months,
    totals,
    trackedMonths: months.filter((m) => m.spent > 0 || m.income > 0).length,
    expenseCount: count.rows[0].n as number,
    topCategories: cats.rows.map((c) => ({ categoryId: c.id, name: c.name, icon: c.icon ?? null, color: c.color ?? null, amount: Number(c.amount) })),
    biggestExpense: b ? { description: b.description as string, category: b.category as string, amount: Number(b.amount), date: b.date as string } : null,
    busiestWeekday: w ? { dow: w.dow as number, total: Number(w.total) } : null,
    goalsReached,
  };
}
