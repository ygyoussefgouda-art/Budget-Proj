/**
 * 4.1.5 "Looks like it repeats": expenses paid about once a month with the same description and a similar amount,
 * that aren't a recurring expense yet. The Recurring sheet offers to make each one recurring, or to stop asking
 * ("Not recurring", kept in recurring_dismissals by the lower-cased description).
 *
 * The rule, kept simple on purpose (docs: MEMORY.md):
 * - same description (case and spaces ignored), in at least 3 of the last 4 calendar months;
 * - about once a month (no more than one extra in the whole window), so a daily coffee doesn't count;
 * - amounts within 15% of each other; the last one in the past 45 days;
 * - expenses a recurring rule already added don't count, and a description that already has a rule is skipped.
 */
import { Router } from 'express';
import type { Db, Queryable } from './db.js';
import { addDays, localToday, parts, isoOf } from './dates.js';
import { ah } from './http.js';
import { underLimit } from './limits.js';
import { schemas } from './validation.js';

export interface RepeatSuggestion {
  /** The lower-cased description the suggestion is about (what "Not recurring" stores). */
  pattern: string;
  description: string;
  categoryId: number;
  accountId: number | null;
  /** The latest amount and day of the month. */
  amount: number;
  day: number;
  /** In how many of the last 4 months it was paid. */
  months: number;
}

export const repeatPattern = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

export async function repeatSuggestions(q: Queryable, u: number, today: string): Promise<RepeatSuggestion[]> {
  const [y, m] = parts(today);
  const from = isoOf(m > 3 ? y : y - 1, ((m - 4 + 12) % 12) + 1, 1); // the 1st of the month 3 months back
  const rows = (
    await q.query(
      `SELECT e.date, e.amount, e.description, e.category_id, e.account_id FROM expenses e
       WHERE e.user_id = $1 AND e.date >= $2 AND e.date <= $3 AND btrim(e.description) <> ''
         AND NOT EXISTS (SELECT 1 FROM recurring_occurrences o WHERE o.expense_id = e.id)
       ORDER BY e.date, e.id`,
      [u, from, today],
    )
  ).rows;
  const ruled = new Set(
    (await q.query('SELECT description FROM recurring_rules WHERE user_id = $1', [u])).rows.map((r) => repeatPattern(r.description as string)),
  );
  const dismissed = new Set((await q.query('SELECT pattern FROM recurring_dismissals WHERE user_id = $1', [u])).rows.map((r) => r.pattern as string));

  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    const key = repeatPattern(r.description as string);
    if (!key || ruled.has(key) || dismissed.has(key)) continue;
    const g = groups.get(key);
    if (g) g.push(r);
    else groups.set(key, [r]);
  }

  const recent = addDays(today, -45);
  const out: RepeatSuggestion[] = [];
  for (const [pattern, list] of groups) {
    const months = new Set(list.map((r) => (r.date as string).slice(0, 7))).size;
    if (months < 3 || list.length > months + 1) continue;
    const amounts = list.map((r) => Number(r.amount));
    if (Math.max(...amounts) > Math.min(...amounts) * 1.15) continue;
    const last = list[list.length - 1];
    if ((last.date as string) < recent) continue;
    out.push({
      pattern,
      description: (last.description as string).trim(),
      categoryId: last.category_id as number,
      accountId: (last.account_id as number | null) ?? null,
      amount: Number(last.amount),
      day: parts(last.date as string)[2],
      months,
    });
  }
  return out.sort((a, b) => b.amount - a.amount).slice(0, 5);
}

export function repeatRoutes(db: Db): Router {
  const r = Router();
  const uid = (req: { user?: { id: number } }) => req.user!.id;

  r.get(
    '/recurring/suggestions',
    ah(async (req, res) => {
      res.json({ suggestions: await repeatSuggestions(db, uid(req), localToday(req)) });
    }),
  );

  r.post(
    '/recurring/suggestions/dismiss',
    ah(async (req, res) => {
      const b = schemas.repeatDismiss.parse(req.body);
      const u = uid(req);
      await db.tx(async (q) => {
        await underLimit(q, 'recurring_dismissals', u);
        await q.query('INSERT INTO recurring_dismissals(user_id, pattern) VALUES ($1, $2) ON CONFLICT DO NOTHING', [u, repeatPattern(b.pattern)]);
      });
      res.json({ ok: true });
    }),
  );

  return r;
}
