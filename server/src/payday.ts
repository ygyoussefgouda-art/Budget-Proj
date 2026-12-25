/**
 * 6.1.2 "Save on payday": a goal with a monthly amount and the switch on asks once per budget month, from its first day
 * (the user's payday) until answered: save it (a normal deposit) or not this month. It only records the saving.
 */
import { Router } from 'express';
import { entryAccount } from './accounts.js';
import { localToday, periodStart } from './dates.js';
import type { Db, Queryable, Row } from './db.js';
import { ah, HttpError } from './http.js';
import { underLimit } from './limits.js';
import { goalsWithBalance, mapGoalEntry } from './repo.js';
import { id as idSchema, schemas } from './validation.js';

type Goal = Awaited<ReturnType<typeof goalsWithBalance>>[number];

/** The goals waiting for an answer this budget month; never more than what is still missing from the target. */
export function paydayDue(goals: Goal[], today: string, startDay: number) {
  const date = periodStart(today, startDay);
  return goals
    .filter((g) => g.askPayday && g.monthly > 0 && (g.balance ?? 0) < g.target && (!g.paydayDone || g.paydayDone < date))
    .map((g) => ({ goalId: g.id as number, name: g.name as string, date, amount: Math.min(g.monthly, g.target - (g.balance ?? 0)) as number }));
}

/** What `payday_done` becomes when the switch is turned on: ask today if today is payday, else from the next one. */
export const paydayDoneOnSwitch = (today: string, startDay: number): string | null => (periodStart(today, startDay) === today ? null : today);

export function paydayRoutes(db: Db): Router {
  const r = Router();

  /** Locks the goal and marks this month answered, or 409 when it isn't waiting (a second tap, another phone). */
  const answer = async (q: Queryable, u: number, goalId: number, today: string, startDay: number): Promise<Row> => {
    const locked = await q.query('SELECT id FROM goals WHERE id = $1 AND user_id = $2 FOR UPDATE', [goalId, u]);
    if (!locked.rows.length) throw new HttpError(404, 'Goal not found.');
    const due = paydayDue(await goalsWithBalance(q, u), today, startDay).find((d) => d.goalId === goalId);
    if (!due) throw new HttpError(409, 'This goal is no longer waiting for an answer.', 'not_due');
    await q.query('UPDATE goals SET payday_done = $3 WHERE id = $1 AND user_id = $2', [goalId, u, today]);
    return due;
  };

  r.post(
    '/goals/:id/payday/save',
    ah(async (req, res) => {
      const goalId = idSchema.parse(req.params.id);
      const b = schemas.paydaySave.parse(req.body);
      const u = req.user!.id;
      const today = localToday(req);
      const row = await db.tx(async (q) => {
        await answer(q, u, goalId, today, req.user!.monthStartDay);
        await underLimit(q, 'goal_entries', u);
        const acc = await entryAccount(q, u, b.accountId);
        return (
          await q.query(
            `INSERT INTO goal_entries(user_id, goal_id, date, type, amount, note, account_id) VALUES ($1, $2, $3, 'deposit', $4, '', $5) RETURNING *`,
            [u, goalId, today, b.amount, acc],
          )
        ).rows[0];
      });
      res.status(201).json(mapGoalEntry(row));
    }),
  );

  r.post(
    '/goals/:id/payday/skip',
    ah(async (req, res) => {
      const goalId = idSchema.parse(req.params.id);
      await db.tx((q) => answer(q, req.user!.id, goalId, localToday(req), req.user!.monthStartDay));
      res.json({ ok: true });
    }),
  );

  return r;
}
