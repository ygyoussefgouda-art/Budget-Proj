/**
 * 3.11.0 planned expenses: an expense saved ahead for a future day. On that day (or later, until answered) it shows
 * as due, and the user either adds it with the real amount or says it didn't happen. Each plan is handled once:
 * the status moves from 'planned' only through a guarded UPDATE, so two taps can't add it twice.
 */
import { Router } from 'express';
import type { Db, Queryable, Row } from './db.js';
import { addDays, localToday } from './dates.js';
import { ah, HttpError } from './http.js';
import { underLimit } from './limits.js';
import { mapExpense } from './repo.js';
import { ownAccount } from './accounts.js';
import { id as idSchema, schemas } from './validation.js';

/** How far back an unanswered plan still asks (older ones stay listed as planned, without the prompt). */
export const PLANNED_LOOKBACK_DAYS = 60;

export interface PlannedItem {
  id: number;
  date: string;
  amount: number;
  categoryId: number;
  description: string;
  accountId: number | null;
}

const mapPlanned = (r: Row): PlannedItem => ({
  id: r.id,
  date: r.due_date,
  amount: r.amount,
  categoryId: r.category_id,
  description: r.description,
  accountId: (r.account_id as number | null) ?? null, // 4.0.0
});

/** Plans that are due (today or earlier, within the look-back) and not answered yet, oldest first. */
export async function plannedDue(q: Queryable, u: number, today: string): Promise<PlannedItem[]> {
  const r = await q.query(
    `SELECT * FROM planned_expenses WHERE user_id = $1 AND status = 'planned' AND due_date <= $2 AND due_date >= $3
     ORDER BY due_date, id`,
    [u, today, addDays(today, -PLANNED_LOOKBACK_DAYS)],
  );
  return r.rows.map(mapPlanned);
}

export function plannedRoutes(db: Db): Router {
  const r = Router();
  const uid = (req: { user?: { id: number } }) => req.user!.id;
  const pid = (v: unknown) => idSchema.parse(v);

  const checkCategory = async (q: Queryable, u: number, categoryId: number) => {
    const c = await q.query('SELECT 1 FROM categories WHERE id = $1 AND user_id = $2', [categoryId, u]);
    if (!c.rows.length) throw new HttpError(400, 'Pick a valid category.');
  };

  // Every plan not answered yet (upcoming and due), soonest first.
  r.get(
    '/planned',
    ah(async (req, res) => {
      const rows = (
        await db.query(`SELECT * FROM planned_expenses WHERE user_id = $1 AND status = 'planned' ORDER BY due_date, id`, [uid(req)])
      ).rows;
      res.json({ planned: rows.map(mapPlanned) });
    }),
  );

  r.post(
    '/planned',
    ah(async (req, res) => {
      const b = schemas.planned.parse(req.body);
      const u = uid(req);
      if (b.date <= localToday(req)) throw new HttpError(400, 'Pick a day after today to plan an expense.');
      const row = await db.tx(async (q) => {
        await checkCategory(q, u, b.categoryId);
        await underLimit(q, 'planned_expenses', u);
        const acc = await ownAccount(q, u, b.accountId);
        return (
          await q.query(
            `INSERT INTO planned_expenses(user_id, category_id, due_date, amount, description, account_id) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
            [u, b.categoryId, b.date, b.amount, b.description, acc],
          )
        ).rows[0];
      });
      res.status(201).json(mapPlanned(row));
    }),
  );

  r.put(
    '/planned/:id',
    ah(async (req, res) => {
      const planId = pid(req.params.id);
      const b = schemas.planned.parse(req.body);
      const u = uid(req);
      if (b.date <= localToday(req)) throw new HttpError(400, 'Pick a day after today to plan an expense.');
      const row = await db.tx(async (q) => {
        await checkCategory(q, u, b.categoryId);
        const acc = await ownAccount(q, u, b.accountId);
        return (
          await q.query(
            `UPDATE planned_expenses SET category_id = $3, due_date = $4, amount = $5, description = $6,
               account_id = CASE WHEN $8::boolean THEN $7::bigint ELSE account_id END
             WHERE id = $1 AND user_id = $2 AND status = 'planned' RETURNING *`,
            [planId, u, b.categoryId, b.date, b.amount, b.description, acc, b.accountId !== undefined],
          )
        ).rows[0];
      });
      if (!row) throw new HttpError(404, 'Planned expense not found.');
      res.json(mapPlanned(row));
    }),
  );

  r.delete(
    '/planned/:id',
    ah(async (req, res) => {
      const d = await db.query(`DELETE FROM planned_expenses WHERE id = $1 AND user_id = $2 AND status = 'planned'`, [
        pid(req.params.id),
        uid(req),
      ]);
      if (!d.rowCount) throw new HttpError(404, 'Planned expense not found.');
      res.status(204).end();
    }),
  );

  // On the day: add it as a real expense (the amount, category and note can change), dated the planned day.
  r.post(
    '/planned/:id/add',
    ah(async (req, res) => {
      const planId = pid(req.params.id);
      const b = schemas.plannedAdd.parse(req.body);
      const u = uid(req);
      const today = localToday(req);
      const e = await db.tx(async (q) => {
        const plan = (
          await q.query(
            `UPDATE planned_expenses SET status = 'added', handled_at = now()
             WHERE id = $1 AND user_id = $2 AND status = 'planned' AND due_date <= $3 RETURNING *`,
            [planId, u, today],
          )
        ).rows[0];
        if (!plan) throw new HttpError(409, 'This planned expense is no longer waiting for an answer.', 'not_due');
        const categoryId = b.categoryId ?? plan.category_id;
        await checkCategory(q, u, categoryId);
        await underLimit(q, 'expenses', u);
        // 4.0.0: the account named when answering, else the plan's own.
        const acc = b.accountId !== undefined ? await ownAccount(q, u, b.accountId) : (plan.account_id ?? null);
        const exp = (
          await q.query(
            `INSERT INTO expenses(user_id, date, category_id, description, amount, account_id) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
            [u, plan.due_date, categoryId, b.description ?? plan.description, b.amount, acc],
          )
        ).rows[0];
        await q.query('UPDATE planned_expenses SET expense_id = $1 WHERE id = $2', [exp.id, planId]);
        return exp;
      });
      res.status(201).json(mapExpense(e));
    }),
  );

  r.post(
    '/planned/:id/skip',
    ah(async (req, res) => {
      const d = await db.query(
        `UPDATE planned_expenses SET status = 'skipped', handled_at = now()
         WHERE id = $1 AND user_id = $2 AND status = 'planned' AND due_date <= $3`,
        [pid(req.params.id), uid(req), localToday(req)],
      );
      if (!d.rowCount) throw new HttpError(409, 'This planned expense is no longer waiting for an answer.', 'not_due');
      res.json({ ok: true });
    }),
  );

  return r;
}
