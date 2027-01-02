/**
 * 4.0.0 accounts ("where my money is"; owner picked it for 4.0.0). An account holds the balance the user typed on the
 * day they added it (start_balance on start_date); from that day on every movement that names the account changes it:
 * expenses and saving deposits take money out, extra income and the month's fixed income (on the first day of the
 * budget month, when the budget names an account) bring it in, loans move it both ways, transfers move it between
 * accounts and "Fix balance" stores a correction. Older entries never count (owner: "start from today").
 * 6.2.0: nor does the month's fixed income on the account's own first day: the balance typed that day is what is there.
 * 5.7.1 (owner): accounts are required. The app asks for the first one before anything else, and a new entry that names
 * none (an older app, the offline queue) goes to the first account. The budget maths still ignores accounts entirely.
 */
import { Router } from 'express';
import type { Db, Queryable, Row } from './db.js';
import { localToday } from './dates.js';
import { ah, HttpError } from './http.js';
import { underLimit } from './limits.js';
import { ensureMonth } from './repo.js';
import { id as idSchema, schemas } from './validation.js';

export interface Account {
  id: number;
  name: string;
  kind: 'cash' | 'bank' | 'wallet' | 'other';
  startBalance: number;
  startDate: string;
  archived: boolean;
  balance: number;
}

const mapAccount = (r: Row): Account => ({
  id: r.id,
  name: r.name,
  kind: r.kind,
  startBalance: r.start_balance,
  startDate: r.start_date,
  archived: r.archived,
  balance: Number(r.balance ?? r.start_balance),
});

/** The first day of budget month `month` ('YYYY-MM') when months start on day `startDay`, as SQL. */
const monthStartSql = (month: string, startDay: string) => `((${month} || '-01')::date + (${startDay}::int - 1))`;

/**
 * Every signed money movement that names an account, as SQL ($1 = user id, $3 = month start day).
 * Columns: account_id, date, amount (+ in, − out), kind, ref_id, title, sub.
 */
const MOVES = `
  SELECT e.account_id, e.date, -e.amount AS amount, 'expense' AS kind, e.id AS ref_id,
         COALESCE(NULLIF(e.description, ''), c.name) AS title, c.name AS sub
    FROM expenses e JOIN categories c ON c.id = e.category_id WHERE e.user_id = $1 AND e.account_id IS NOT NULL
  UNION ALL
  SELECT account_id, date, amount, 'income', id, COALESCE(NULLIF(description, ''), 'Extra income'), 'Extra income'
    FROM incomes WHERE user_id = $1 AND account_id IS NOT NULL
  UNION ALL
  SELECT income_account_id, ${monthStartSql('month', '$3')}, income, 'monthly-income', NULL, 'Monthly income', month
    FROM month_budgets WHERE user_id = $1 AND income_account_id IS NOT NULL AND income > 0
  UNION ALL
  SELECT ge.account_id, ge.date, CASE WHEN ge.type = 'deposit' THEN -ge.amount ELSE ge.amount END,
         CASE WHEN ge.type = 'deposit' THEN 'deposit' ELSE 'withdrawal' END, ge.id,
         CASE WHEN ge.type = 'deposit' THEN 'Saved' ELSE 'Withdrawn' END, g.name
    FROM goal_entries ge JOIN goals g ON g.id = ge.goal_id WHERE ge.user_id = $1 AND ge.account_id IS NOT NULL
  UNION ALL
  SELECT account_id, date, CASE WHEN (direction = 'borrowed') = (kind = 'principal') THEN amount ELSE -amount END,
         CASE WHEN direction = 'borrowed' AND kind = 'principal' THEN 'borrow'
              WHEN direction = 'borrowed' THEN 'repay'
              WHEN kind = 'principal' THEN 'lend' ELSE 'received' END,
         id, person, 'Loans'
    FROM loan_entries WHERE user_id = $1 AND account_id IS NOT NULL
  UNION ALL
  SELECT t.from_account_id, t.date, -t.amount, 'transfer-out', t.id, a.name, t.note
    FROM account_transfers t JOIN accounts a ON a.id = t.to_account_id WHERE t.user_id = $1
  UNION ALL
  SELECT t.to_account_id, t.date, t.amount, 'transfer-in', t.id, a.name, t.note
    FROM account_transfers t JOIN accounts a ON a.id = t.from_account_id WHERE t.user_id = $1
  UNION ALL
  SELECT account_id, date, amount, 'fix', id, 'Balance fixed', note FROM account_adjustments WHERE user_id = $1`;

/** Which moves change an account (`m` a move, `start` its start date): all from its first day on, but that day's monthly income. */
const countsSql = (start: string) => `(m.date > ${start} OR (m.date = ${start} AND m.kind <> 'monthly-income'))`;

/** Budget month ('YYYY-MM') that date `d` falls in when months start on day `startDay`. */
export function budgetMonthOf(d: string, startDay: number): string {
  const [y, m, day] = d.split('-').map(Number);
  if (day >= startDay) return `${y}-${String(m).padStart(2, '0')}`;
  const pm = m === 1 ? 12 : m - 1;
  return `${m === 1 ? y - 1 : y}-${String(pm).padStart(2, '0')}`;
}

const nextMonth = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
};

const startDayOf = async (q: Queryable, u: number) =>
  ((await q.query('SELECT month_start_day FROM users WHERE id = $1', [u])).rows[0]?.month_start_day as number) || 1;

/**
 * The month's fixed income only reaches an account through that month's budget row, so make sure a row exists for
 * every budget month from the oldest account's start to today (a month the app wasn't opened in still pays in).
 */
async function ensureAccountMonths(q: Queryable, u: number, today: string, startDay: number) {
  const first = (await q.query('SELECT MIN(start_date) AS d FROM accounts WHERE user_id = $1 AND NOT archived', [u])).rows[0]?.d as
    | string
    | null;
  if (!first) return;
  const last = budgetMonthOf(today, startDay);
  for (let m = budgetMonthOf(first, startDay), n = 0; m <= last && n < 120; m = nextMonth(m), n++) await ensureMonth(q, u, m);
}

/** Accounts with today's balance (archived ones too when asked), in the user's order. */
export async function accountBalances(q: Queryable, u: number, today: string, opts: { archived?: boolean } = {}): Promise<Account[]> {
  const startDay = await startDayOf(q, u);
  await ensureAccountMonths(q, u, today, startDay);
  const r = await q.query(
    `WITH moves AS (${MOVES})
     SELECT a.*, a.start_balance + COALESCE((
       SELECT SUM(m.amount) FROM moves m WHERE m.account_id = a.id AND ${countsSql('a.start_date')} AND m.date <= $2::date
     ), 0) AS balance
     FROM accounts a WHERE a.user_id = $1 ${opts.archived ? '' : 'AND NOT a.archived'} ORDER BY a.sort, a.id`,
    [u, today, startDay],
  );
  return r.rows.map(mapAccount);
}

/** An account id from a request body: null/undefined stays null; someone else's (or a missing one) is refused. */
export async function ownAccount(q: Queryable, u: number, accountId: number | null | undefined): Promise<number | null> {
  if (accountId == null) return null;
  const r = await q.query('SELECT 1 FROM accounts WHERE id = $1 AND user_id = $2', [accountId, u]);
  if (!r.rows.length) throw new HttpError(400, 'Pick a valid account.');
  return accountId;
}

/** 5.7.1: the account a NEW entry uses: the one it names, else the first active one (none only before the setup). */
export async function entryAccount(q: Queryable, u: number, accountId: number | null | undefined): Promise<number | null> {
  if (accountId != null) return ownAccount(q, u, accountId);
  const r = await q.query('SELECT id FROM accounts WHERE user_id = $1 AND NOT archived ORDER BY sort, id LIMIT 1', [u]);
  return (r.rows[0]?.id as number | undefined) ?? null;
}

/** Whether anything still points at the account (then it can only be archived, never deleted). */
async function inUse(q: Queryable, u: number, accountId: number) {
  const r = await q.query(
    `SELECT EXISTS (SELECT 1 FROM expenses WHERE user_id = $1 AND account_id = $2)
         OR EXISTS (SELECT 1 FROM incomes WHERE user_id = $1 AND account_id = $2)
         OR EXISTS (SELECT 1 FROM goal_entries WHERE user_id = $1 AND account_id = $2)
         OR EXISTS (SELECT 1 FROM loan_entries WHERE user_id = $1 AND account_id = $2)
         OR EXISTS (SELECT 1 FROM recurring_rules WHERE user_id = $1 AND account_id = $2)
         OR EXISTS (SELECT 1 FROM planned_expenses WHERE user_id = $1 AND account_id = $2 AND status = 'planned')
         OR EXISTS (SELECT 1 FROM month_budgets WHERE user_id = $1 AND income_account_id = $2)
         OR EXISTS (SELECT 1 FROM account_transfers WHERE user_id = $1 AND (from_account_id = $2 OR to_account_id = $2))
         OR EXISTS (SELECT 1 FROM account_adjustments WHERE user_id = $1 AND account_id = $2) AS used`,
    [u, accountId],
  );
  return r.rows[0].used as boolean;
}

export function accountRoutes(db: Db): Router {
  const r = Router();
  const uid = (req: { user?: { id: number } }) => req.user!.id;
  const pid = (v: unknown) => idSchema.parse(v);

  const one = async (q: Queryable, u: number, accountId: number, today: string) => {
    const a = (await accountBalances(q, u, today, { archived: true })).find((x) => x.id === accountId);
    if (!a) throw new HttpError(404, 'Account not found.');
    return a;
  };

  r.get(
    '/accounts',
    ah(async (req, res) => {
      const accounts = await db.tx((q) => accountBalances(q, uid(req), localToday(req), { archived: true }));
      const total = accounts.filter((a) => !a.archived).reduce((s, a) => s + a.balance, 0);
      res.json({ accounts, total });
    }),
  );

  const add = async (q: Queryable, u: number, b: { name: string; kind: string; balance: number }, today: string) => {
    await underLimit(q, 'accounts', u);
    const sort = (await q.query('SELECT COALESCE(MAX(sort), 0) + 1 AS s FROM accounts WHERE user_id = $1', [u])).rows[0].s;
    const row = await q.query(
      `INSERT INTO accounts(user_id, name, kind, start_balance, start_date, sort) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [u, b.name, b.kind, b.balance, today, sort],
    );
    return row.rows[0].id as number;
  };

  r.post(
    '/accounts',
    ah(async (req, res) => {
      const b = schemas.account.parse(req.body);
      const u = uid(req);
      const today = localToday(req);
      const a = await db.tx(async (q) => one(q, u, await add(q, u, b, today), today));
      res.status(201).json(a);
    }),
  );

  // 5.7.1: the required first step: the accounts someone starts with, all or none. Sent twice (a double tap, a second
  // phone), it adds nothing the second time.
  r.post(
    '/accounts/setup',
    ah(async (req, res) => {
      const b = schemas.accountSetup.parse(req.body);
      const u = uid(req);
      const today = localToday(req);
      const accounts = await db.tx(async (q) => {
        await q.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [u]);
        const have = await q.query('SELECT 1 FROM accounts WHERE user_id = $1 AND NOT archived LIMIT 1', [u]);
        if (!have.rows.length) for (const x of b.accounts) await add(q, u, x, today);
        return accountBalances(q, u, today);
      });
      res.status(201).json({ accounts });
    }),
  );

  // Rename, change the kind, archive or bring back. (The balance changes through "Fix balance", so history stays true.)
  r.put(
    '/accounts/:id',
    ah(async (req, res) => {
      const accountId = pid(req.params.id);
      const b = schemas.accountUpdate.parse(req.body);
      const u = uid(req);
      const a = await db.tx(async (q) => {
        const d = await q.query(
          `UPDATE accounts SET name = COALESCE($3, name), kind = COALESCE($4, kind), archived = COALESCE($5, archived)
           WHERE id = $1 AND user_id = $2`,
          [accountId, u, b.name ?? null, b.kind ?? null, b.archived ?? null],
        );
        if (!d.rowCount) throw new HttpError(404, 'Account not found.');
        return one(q, u, accountId, localToday(req));
      });
      res.json(a);
    }),
  );

  r.delete(
    '/accounts/:id',
    ah(async (req, res) => {
      const accountId = pid(req.params.id);
      const u = uid(req);
      await db.tx(async (q) => {
        const ex = await q.query('SELECT 1 FROM accounts WHERE id = $1 AND user_id = $2', [accountId, u]);
        if (!ex.rows.length) throw new HttpError(404, 'Account not found.');
        if (await inUse(q, u, accountId)) throw new HttpError(409, 'This account has history. Archive it instead.', 'in_use');
        await q.query('DELETE FROM accounts WHERE id = $1 AND user_id = $2', [accountId, u]);
      });
      res.status(204).end();
    }),
  );

  // The account's movements, newest first (paged by `before` = an offset into the list).
  r.get(
    '/accounts/:id/moves',
    ah(async (req, res) => {
      const accountId = pid(req.params.id);
      const { offset, limit } = schemas.accountMovesQuery.parse(req.query);
      const u = uid(req);
      const today = localToday(req);
      const out = await db.tx(async (q) => {
        const a = await one(q, u, accountId, today);
        const startDay = await startDayOf(q, u);
        const rows = (
          await q.query(
            `WITH moves AS (${MOVES})
             SELECT * FROM moves m WHERE m.account_id = $2 AND ${countsSql('$4::date')} AND m.date <= $5::date
             ORDER BY date DESC, kind, ref_id DESC NULLS LAST LIMIT $6 OFFSET $7`,
            [u, accountId, startDay, a.startDate, today, limit + 1, offset],
          )
        ).rows;
        return { account: a, moves: rows.slice(0, limit).map((m) => ({ date: m.date, amount: Number(m.amount), kind: m.kind, id: m.ref_id, title: m.title, sub: m.sub ?? '' })), more: rows.length > limit };
      });
      res.json(out);
    }),
  );

  r.post(
    '/account-transfers',
    ah(async (req, res) => {
      const b = schemas.transfer.parse(req.body);
      const u = uid(req);
      const row = await db.tx(async (q) => {
        await ownAccount(q, u, b.from);
        await ownAccount(q, u, b.to);
        await underLimit(q, 'account_transfers', u);
        return (
          await q.query(
            `INSERT INTO account_transfers(user_id, from_account_id, to_account_id, amount, date, note) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
            [u, b.from, b.to, b.amount, b.date, b.note],
          )
        ).rows[0];
      });
      res.status(201).json({ id: row.id, from: row.from_account_id, to: row.to_account_id, amount: row.amount, date: row.date, note: row.note });
    }),
  );

  r.delete(
    '/account-transfers/:id',
    ah(async (req, res) => {
      const d = await db.query('DELETE FROM account_transfers WHERE id = $1 AND user_id = $2', [pid(req.params.id), uid(req)]);
      if (!d.rowCount) throw new HttpError(404, 'Transfer not found.');
      res.status(204).end();
    }),
  );

  r.delete(
    '/account-adjustments/:id',
    ah(async (req, res) => {
      const d = await db.query('DELETE FROM account_adjustments WHERE id = $1 AND user_id = $2', [pid(req.params.id), uid(req)]);
      if (!d.rowCount) throw new HttpError(404, 'Correction not found.');
      res.status(204).end();
    }),
  );

  // "Fix balance": the user types what the bank shows; the difference is stored as a correction dated today.
  r.post(
    '/accounts/:id/fix',
    ah(async (req, res) => {
      const accountId = pid(req.params.id);
      const b = schemas.accountFix.parse(req.body);
      const u = uid(req);
      const today = localToday(req);
      const a = await db.tx(async (q) => {
        const cur = await one(q, u, accountId, today);
        const diff = b.actual - cur.balance;
        if (diff === 0) return cur;
        await underLimit(q, 'account_adjustments', u);
        await q.query(`INSERT INTO account_adjustments(user_id, account_id, amount, date, note) VALUES ($1, $2, $3, $4, $5)`, [
          u,
          accountId,
          diff,
          today,
          b.note,
        ]);
        return one(q, u, accountId, today);
      });
      res.json(a);
    }),
  );

  return r;
}
