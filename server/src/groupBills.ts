/**
 * 3.2.0 Repeating shared bills in a group (rent on the 1st, internet, a weekly cleaner).
 *
 * Owner's choices (2026-11-30, MEMORY.md):
 * - **Ask first.** A due bill shows "Add / Skip" in the group. Add opens the shared-expense form filled in (the
 *   amount can change: electricity), and saving it goes through POST /groups/:id/expenses with `bill: { id, date }`,
 *   which claims that date here. Nothing is added by itself.
 * - Monthly on a day (29–31 = the month's last day) or weekly on a weekday.
 * - Only who set it up or pays it changes it; the group owner can always remove it. Anyone active can Add;
 *   Skip is for who set it up, the payer, or the owner (so nobody quietly skips the rent).
 * - The payer sees a due bill in their inbox (`billsDueFor`).
 *
 * Like every group route, each one starts with `member()` (non-members get 404).
 */
import { Router, type Request } from 'express';
import type { Db, Queryable, Row } from './db.js';
import { addDays, localToday, monthlyDates, weeklyDates } from './dates.js';
import { activity, member, type Membership } from './groups.js';
import { ah, HttpError } from './http.js';
import { GROUP_LIMITS } from './limits.js';
import { splitAmount } from './split.js';
import { id as idSchema, schemas } from './validation.js';

/** How many unhandled dates per bill are kept on the list (older ones drop off). */
const MAX_DUE = 6;
const NOT_FOUND = () => new HttpError(404, 'That repeating bill was not found.', 'not_found');

/** Every scheduled date of `b` between `from` and `to` (inclusive). */
export function billDates(b: Row, from: string, to: string): string[] {
  return b.every === 'week' ? weeklyDates(Number(b.day), b.start_date, from, to) : monthlyDates(Number(b.day), b.start_date, null, from, to);
}

async function handled(q: Queryable, billIds: number[]) {
  const out = new Map<number, Set<string>>();
  if (!billIds.length) return out;
  const r = await q.query("SELECT bill_id, to_char(due_date, 'YYYY-MM-DD') AS d FROM group_bill_dates WHERE bill_id = ANY($1::bigint[])", [billIds]);
  for (const row of r.rows) {
    const id = Number(row.bill_id);
    if (!out.has(id)) out.set(id, new Set());
    out.get(id)!.add(row.d);
  }
  return out;
}

/** Due dates of `b` up to `today` that nobody added or skipped yet (oldest first, at most MAX_DUE). */
const pendingOf = (b: Row, done: Set<string> | undefined, today: string) =>
  b.paused ? [] : billDates(b, b.start_date, today).filter((d) => !done?.has(d)).slice(-MAX_DUE);

const nextOf = (b: Row, today: string) => (b.paused ? null : (billDates(b, addDays(today, 1), addDays(today, 62))[0] ?? null));

const SELECT_BILL = `SELECT id, group_id, created_by, paid_by, amount, description, split, parts, every, day,
  to_char(start_date, 'YYYY-MM-DD') AS start_date, paused FROM group_bills`;

/** Who may change a bill: who set it up or pays it. Removing (and skipping) is also open to the owner. */
const mayEdit = (b: Row, me: Membership) => Number(b.created_by) === me.id || Number(b.paid_by) === me.id;
const mayRemove = (b: Row, me: Membership) => mayEdit(b, me) || me.role === 'owner';

/**
 * Adding a shared expense for a due bill (from POST /groups/:id/expenses): claims the date so it can't be added
 * twice. Throws if the bill isn't in this group, the date isn't one of its due dates, or it's already handled.
 */
export async function claimBillDate(q: Queryable, groupId: number, ref: { id: number; date: string }, me: Membership, today: string) {
  const b = (await q.query(`${SELECT_BILL} WHERE id = $1 AND group_id = $2 FOR UPDATE`, [ref.id, groupId])).rows[0];
  if (!b) throw NOT_FOUND();
  if (ref.date > today || !billDates(b, ref.date, ref.date).length) throw new HttpError(400, 'That bill is not due on that date.', 'bad_date');
  const ins = await q.query(
    `INSERT INTO group_bill_dates(bill_id, due_date, status, handled_by) VALUES ($1, $2, 'added', $3)
     ON CONFLICT (bill_id, due_date) DO NOTHING RETURNING bill_id`,
    [ref.id, ref.date, me.id],
  );
  if (!ins.rows.length) throw new HttpError(409, 'Someone already added or skipped this bill.', 'already_handled');
}

/** Links the claimed date to the shared expense it became. */
export const linkBillExpense = (q: Queryable, ref: { id: number; date: string }, expenseId: number) =>
  q.query('UPDATE group_bill_dates SET expense_id = $3 WHERE bill_id = $1 AND due_date = $2', [ref.id, ref.date, expenseId]);

/** Inbox (friends.ts): bills I pay that are due and not handled yet, newest date per bill. */
export async function billsDueFor(q: Queryable, userId: number, today: string) {
  const bills = (
    await q.query(
      `SELECT b.id, b.group_id, b.amount, b.description, b.every, b.day, to_char(b.start_date, 'YYYY-MM-DD') AS start_date, b.paused,
         g.name AS group_name
       FROM group_bills b JOIN group_members m ON m.id = b.paid_by JOIN groups g ON g.id = b.group_id
       WHERE m.user_id = $1 AND m.status = 'active' AND NOT b.paused AND g.archived_at IS NULL`,
      [userId],
    )
  ).rows;
  const done = await handled(q, bills.map((b) => Number(b.id)));
  const out: { billId: number; groupId: number; groupName: string; description: string; amount: number; date: string }[] = [];
  for (const b of bills) {
    const pending = pendingOf(b, done.get(Number(b.id)), today);
    if (pending.length) {
      out.push({ billId: Number(b.id), groupId: Number(b.group_id), groupName: b.group_name, description: b.description, amount: Number(b.amount), date: pending[pending.length - 1] });
    }
  }
  return out;
}

export function groupBillRoutes(db: Db): Router {
  const r = Router();
  const uid = (req: Request) => req.user!.id;
  const pid = (v: unknown) => idSchema.parse(v);

  /** Payer and everyone in the split must be active members of the group (people already on the bill may stay). */
  const checkPeople = async (q: Queryable, groupId: number, ids: number[], allowed: Set<number> = new Set()) => {
    const rows = (await q.query('SELECT id, status, user_id FROM group_members WHERE group_id = $1 AND id = ANY($2::bigint[])', [groupId, ids])).rows;
    const ok = new Set(rows.filter((m) => (m.status === 'active' && m.user_id !== null) || allowed.has(Number(m.id))).map((m) => Number(m.id)));
    if (ids.some((i) => !ok.has(i))) throw new HttpError(400, 'Pick people who are in this group.', 'bad_member');
  };
  const parse = (body: unknown) => {
    const b = schemas.groupBill.parse(body);
    splitAmount(b.amount, b.split, b.members); // the same checks as a shared expense (exact amounts add up, …)
    return b;
  };
  const bill = async (q: Queryable, groupId: number, billId: number, lock = false) => {
    const b = (await q.query(`${SELECT_BILL} WHERE id = $1 AND group_id = $2${lock ? ' FOR UPDATE' : ''}`, [billId, groupId])).rows[0];
    if (!b) throw NOT_FOUND();
    return b;
  };

  r.get(
    '/groups/:id/bills',
    ah(async (req, res) => {
      const groupId = pid(req.params.id);
      const me = await member(db, groupId, uid(req), ['active', 'left']);
      const today = localToday(req);
      const rows = (await db.query(`${SELECT_BILL} WHERE group_id = $1 ORDER BY paused, id`, [groupId])).rows;
      const done = await handled(db, rows.map((b) => Number(b.id)));
      const active = me.status === 'active';
      const bills = rows.map((b) => ({
        id: Number(b.id),
        paidBy: Number(b.paid_by),
        createdBy: Number(b.created_by),
        amount: Number(b.amount),
        description: b.description as string,
        split: b.split as string,
        members: b.parts as { memberId: number; weight?: number; share?: number }[],
        every: b.every as 'month' | 'week',
        day: Number(b.day),
        startDate: b.start_date as string,
        paused: !!b.paused,
        nextDate: nextOf(b, today),
        canEdit: active && mayEdit(b, me),
        canRemove: active && mayRemove(b, me),
      }));
      const due = rows
        .flatMap((b) =>
          pendingOf(b, done.get(Number(b.id)), today).map((date) => ({
            billId: Number(b.id),
            date,
            amount: Number(b.amount),
            description: b.description as string,
            paidBy: Number(b.paid_by),
            canAdd: active,
            canSkip: active && mayRemove(b, me),
          })),
        )
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.billId - b.billId));
      res.json({ bills, due });
    }),
  );

  r.post(
    '/groups/:id/bills',
    ah(async (req, res) => {
      const groupId = pid(req.params.id);
      const b = parse(req.body);
      const today = localToday(req);
      const id = await db.tx(async (q) => {
        const me = await member(q, groupId, uid(req));
        const n = (await q.query('SELECT COUNT(*)::int AS n FROM group_bills WHERE group_id = $1', [groupId])).rows[0].n;
        if (n >= GROUP_LIMITS.billsPerGroup) throw new HttpError(409, 'This group has the most repeating bills it can have.', 'limit');
        await checkPeople(q, groupId, [b.paidBy, ...b.members.map((m) => m.memberId)]);
        const row = (
          await q.query(
            `INSERT INTO group_bills(group_id, created_by, paid_by, amount, description, split, parts, every, day, start_date, paused)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
            [groupId, me.id, b.paidBy, b.amount, b.description, b.split, JSON.stringify(b.members), b.every, b.day, b.startDate ?? today, b.paused],
          )
        ).rows[0];
        await activity(q, groupId, me.id, 'bill_created', { billId: Number(row.id), amount: b.amount, description: b.description, every: b.every, day: b.day });
        return Number(row.id);
      });
      res.status(201).json({ id });
    }),
  );

  r.put(
    '/groups/:id/bills/:bid',
    ah(async (req, res) => {
      const groupId = pid(req.params.id);
      const billId = pid(req.params.bid);
      const b = parse(req.body);
      await db.tx(async (q) => {
        const me = await member(q, groupId, uid(req));
        const cur = await bill(q, groupId, billId, true);
        if (!mayEdit(cur, me)) throw new HttpError(403, 'Only the person who set up or pays this bill can change it.', 'forbidden');
        const already = new Set<number>([Number(cur.paid_by), ...(cur.parts as { memberId: number }[]).map((m) => Number(m.memberId))]);
        await checkPeople(q, groupId, [b.paidBy, ...b.members.map((m) => m.memberId)], already);
        // Dates before a new start date are dropped from the due list; already-added months stay as they were.
        await q.query(
          `UPDATE group_bills SET paid_by = $2, amount = $3, description = $4, split = $5, parts = $6, every = $7, day = $8,
             start_date = COALESCE($9, start_date), paused = $10, updated_at = now() WHERE id = $1`,
          [billId, b.paidBy, b.amount, b.description, b.split, JSON.stringify(b.members), b.every, b.day, b.startDate ?? null, b.paused],
        );
        // Only pausing / resuming says so; any other change (amount, name, payer, schedule, split) is "changed".
        const same =
          Number(cur.amount) === b.amount &&
          cur.description === b.description &&
          Number(cur.paid_by) === b.paidBy &&
          cur.every === b.every &&
          Number(cur.day) === b.day &&
          cur.split === b.split &&
          JSON.stringify(cur.parts) === JSON.stringify(b.members);
        const kind = cur.paused !== b.paused && same ? (b.paused ? 'bill_paused' : 'bill_resumed') : 'bill_edited';
        await activity(q, groupId, me.id, kind, { billId, description: b.description, before: { amount: Number(cur.amount) }, after: { amount: b.amount } });
      });
      res.json({ ok: true });
    }),
  );

  r.delete(
    '/groups/:id/bills/:bid',
    ah(async (req, res) => {
      const groupId = pid(req.params.id);
      const billId = pid(req.params.bid);
      await db.tx(async (q) => {
        const me = await member(q, groupId, uid(req));
        const cur = await bill(q, groupId, billId, true);
        if (!mayRemove(cur, me)) throw new HttpError(403, 'Only the person who set up or pays this bill, or the group owner, can remove it.', 'forbidden');
        // Months already added stay as normal shared expenses.
        await q.query('DELETE FROM group_bills WHERE id = $1', [billId]);
        await activity(q, groupId, me.id, 'bill_deleted', { billId, amount: Number(cur.amount), description: cur.description });
      });
      res.json({ ok: true });
    }),
  );

  r.post(
    '/groups/:id/bills/:bid/skip',
    ah(async (req, res) => {
      const groupId = pid(req.params.id);
      const billId = pid(req.params.bid);
      const { date } = schemas.groupBillSkip.parse(req.body);
      const today = localToday(req);
      await db.tx(async (q) => {
        const me = await member(q, groupId, uid(req));
        const cur = await bill(q, groupId, billId, true);
        if (!mayRemove(cur, me)) throw new HttpError(403, 'Only the person who set up or pays this bill, or the group owner, can skip it.', 'forbidden');
        if (date > today || !billDates(cur, date, date).length) throw new HttpError(400, 'That bill is not due on that date.', 'bad_date');
        const ins = await q.query(
          `INSERT INTO group_bill_dates(bill_id, due_date, status, handled_by) VALUES ($1, $2, 'skipped', $3)
           ON CONFLICT (bill_id, due_date) DO NOTHING RETURNING bill_id`,
          [billId, date, me.id],
        );
        if (!ins.rows.length) throw new HttpError(409, 'Someone already added or skipped this bill.', 'already_handled');
        await activity(q, groupId, me.id, 'bill_skipped', { billId, date, description: cur.description });
      });
      res.json({ ok: true });
    }),
  );

  return r;
}
