/**
 * 3.0.0 Shared budgets with friends (docs/PLAN-3.0.md, Part 2), Phase C: groups, members, invites (link/code and
 * exact username), shared expenses and balances.
 *
 * Groups break the "every row has one user_id" rule on purpose, so **every** group route starts with `member()`:
 * it finds the signed-in account's membership in that group, or answers 404 (the same as a group that doesn't
 * exist, so nobody can probe for group ids). Former members can read, not change.
 *
 * Balances are worked out, never stored: what you paid − your shares + what you paid back − what you were paid back.
 */
import { Router, type Request } from 'express';
import { newResetCode, normalizeCode } from './admin.js';
import { sha256 } from './auth.js';
import type { Db, Queryable, Row } from './db.js';
import { ah, HttpError } from './http.js';
import { localToday } from './dates.js';
import { claimBillDate, linkBillExpense } from './groupBills.js';
import { GROUP_LIMITS, underLimit } from './limits.js';
import { splitAmount } from './split.js';
import { id as idSchema, schemas } from './validation.js';
import { avatarUrlSql } from './avatars.js';

const INVITE_DAYS = 7;
const NOT_FOUND = () => new HttpError(404, 'Group not found.', 'not_found');
const BAD_INVITE = () => new HttpError(404, 'This invite is not valid any more. Ask for a new one.', 'bad_invite');

type Status = 'invited' | 'active' | 'left';
export interface Membership { id: number; groupId: number; role: 'owner' | 'member'; status: Status; name: string; currency: string; archived: boolean }

/** The signed-in account's membership in group `groupId` with one of `statuses`, or 404. */
export async function member(q: Queryable, groupId: number, userId: number, statuses: Status[] = ['active']): Promise<Membership> {
  const r = await q.query(
    `SELECT m.id, m.role, m.status, g.id AS group_id, g.name, g.currency, g.archived_at
     FROM group_members m JOIN groups g ON g.id = m.group_id
     WHERE m.group_id = $1 AND m.user_id = $2 AND m.status = ANY($3::text[])`,
    [groupId, userId, statuses],
  );
  const m = r.rows[0];
  if (!m) throw NOT_FOUND();
  return { id: Number(m.id), groupId: Number(m.group_id), role: m.role, status: m.status, name: m.name, currency: m.currency, archived: !!m.archived_at };
}

/** Balance of every member of a group (minor units; + = is owed money, − = owes). */
export async function groupBalances(q: Queryable, groupId: number): Promise<Map<number, number>> {
  const r = await q.query(
    `SELECT m.id,
       COALESCE((SELECT SUM(e.amount) FROM group_expenses e WHERE e.paid_by = m.id AND e.deleted_at IS NULL), 0)
     - COALESCE((SELECT SUM(s.share) FROM group_expense_shares s JOIN group_expenses e ON e.id = s.expense_id
                 WHERE s.member_id = m.id AND e.deleted_at IS NULL), 0)
     + COALESCE((SELECT SUM(x.amount) FROM group_settlements x WHERE x.from_member = m.id AND x.deleted_at IS NULL AND x.confirmed_at IS NOT NULL), 0)
     - COALESCE((SELECT SUM(x.amount) FROM group_settlements x WHERE x.to_member = m.id AND x.deleted_at IS NULL AND x.confirmed_at IS NOT NULL), 0)
       AS balance
     FROM group_members m WHERE m.group_id = $1`,
    [groupId],
  );
  return new Map(r.rows.map((x) => [Number(x.id), Number(x.balance)]));
}

export const activity = (q: Queryable, groupId: number, memberId: number | null, kind: string, detail: object = {}) =>
  q.query('INSERT INTO group_activity(group_id, member_id, kind, detail) VALUES ($1, $2, $3, $4)', [groupId, memberId, kind, JSON.stringify(detail)]);

/** Groups this account is in or invited to (left ones don't count). */
async function underGroupLimit(q: Queryable, userId: number) {
  const n = (await q.query("SELECT COUNT(*)::int AS n FROM group_members WHERE user_id = $1 AND status IN ('active', 'invited')", [userId])).rows[0].n;
  if (n >= GROUP_LIMITS.groupsPerAccount) throw new HttpError(409, 'You are in the most groups an account can have. Leave one first.', 'limit');
}
async function underMemberLimit(q: Queryable, groupId: number) {
  const n = (await q.query("SELECT COUNT(*)::int AS n FROM group_members WHERE group_id = $1 AND status IN ('active', 'invited') AND user_id IS NOT NULL", [groupId])).rows[0].n;
  if (n >= GROUP_LIMITS.membersPerGroup) throw new HttpError(409, 'This group is full.', 'limit');
}

/**
 * Editing a shared expense updates the share each member added to their own budget (owner's plan: "editing the
 * shared expense updates each member's share"). Someone no longer in the split loses that budget entry.
 */
async function syncBudgetShares(q: Queryable, groupId: number, expenseId: number, shares: { memberId: number; share: number }[], date: string) {
  const linked = (
    await q.query(
      `SELECT x.id, m.id AS member_id FROM expenses x
       JOIN group_members m ON m.group_id = $1 AND m.user_id = x.user_id
       WHERE x.group_expense_id = $2`,
      [groupId, expenseId],
    )
  ).rows;
  for (const x of linked) {
    const share = shares.find((s) => s.memberId === Number(x.member_id))?.share ?? 0;
    if (share > 0) await q.query('UPDATE expenses SET amount = $2, date = $3 WHERE id = $1', [x.id, share, date]);
    else await q.query('DELETE FROM expenses WHERE id = $1', [x.id]);
  }
}

/** 6.1.9: one colour per person in every group and in Friends (the web's toneFor of their user id). Only the colour's
 * number is sent, never the id; someone without an account any more gets theirs from the member row. */
const TONES = 6;
const toneOf = (m: Row) => Number(m.user_id ?? m.id) % TONES;

const mapMember = (m: Row, me: number, balances: Map<number, number>) => ({
  id: Number(m.id),
  name: m.display_name as string,
  role: m.role as string,
  status: m.status as Status,
  /** Left the group or deleted their account: their amounts stay, they can't be added to new expenses. */
  former: m.status === 'left' || m.user_id === null,
  isMe: Number(m.id) === me,
  balance: balances.get(Number(m.id)) ?? 0,
  /** 3.11: the member's profile picture (null without one, or once they deleted their account). */
  avatarUrl: (m.avatar_url as string | null | undefined) ?? null,
  tone: toneOf(m),
});

export function groupRoutes(db: Db): Router {
  const r = Router();
  const uid = (req: Request) => req.user!.id;
  const pid = (v: unknown) => idSchema.parse(v);

  // ---------- my groups ----------
  r.get(
    '/groups',
    ah(async (req, res) => {
      const u = uid(req);
      const rows = (
        await db.query(
          `SELECT g.id, g.name, g.currency, m.id AS member_id, m.role, m.status, inv.display_name AS invited_by_name,
             (SELECT COUNT(*)::int FROM group_members x WHERE x.group_id = g.id AND x.status = 'active' AND x.user_id IS NOT NULL) AS members,
             (SELECT MAX(COALESCE(e.updated_at, e.created_at)) FROM group_expenses e WHERE e.group_id = g.id) AS last_activity
           FROM group_members m JOIN groups g ON g.id = m.group_id
           LEFT JOIN group_members inv ON inv.group_id = g.id AND inv.user_id = m.invited_by
           WHERE m.user_id = $1 AND m.status IN ('active', 'invited') AND g.archived_at IS NULL
           ORDER BY m.status = 'invited' DESC, last_activity DESC NULLS LAST, g.id DESC`,
          [u],
        )
      ).rows;
      // 6.1.0: the first few members of the groups you are in, for the pictures on each card (never for an invitation)
      const mine = rows.filter((g) => g.status === 'active').map((g) => Number(g.id));
      const people = new Map<number, { id: number; name: string; avatarUrl: string | null; tone: number }[]>(mine.map((id) => [id, []]));
      if (mine.length) {
        const { rows: faces } = await db.query(
          `SELECT x.group_id, x.id, x.user_id, x.display_name, ${avatarUrlSql('x.user_id')} AS avatar_url
           FROM (SELECT gm.*, ROW_NUMBER() OVER (PARTITION BY gm.group_id ORDER BY gm.id) AS n
                 FROM group_members gm WHERE gm.group_id = ANY($1) AND gm.status = 'active' AND gm.user_id IS NOT NULL) x
           WHERE x.n <= 4 ORDER BY x.group_id, x.id`,
          [mine],
        );
        for (const p of faces) people.get(Number(p.group_id))?.push({ id: Number(p.id), name: p.display_name, avatarUrl: p.avatar_url ?? null, tone: toneOf(p) });
      }
      const groups = [];
      const invitations = [];
      for (const g of rows) {
        if (g.status === 'invited') {
          invitations.push({ id: Number(g.id), name: g.name, members: g.members, invitedBy: g.invited_by_name ?? null });
          continue;
        }
        const balances = await groupBalances(db, Number(g.id));
        groups.push({ id: Number(g.id), name: g.name, currency: g.currency, role: g.role, members: g.members, balance: balances.get(Number(g.member_id)) ?? 0, people: people.get(Number(g.id)) ?? [] });
      }
      res.json({ groups, invitations });
    }),
  );

  r.post(
    '/groups',
    ah(async (req, res) => {
      const { name } = schemas.groupName.parse(req.body);
      const u = req.user!;
      const groupId = await db.tx(async (q) => {
        await underGroupLimit(q, u.id);
        const g = (await q.query('INSERT INTO groups(name, currency, created_by) VALUES ($1, $2, $3) RETURNING id', [name, u.currency || 'EGP', u.id])).rows[0];
        const m = (
          await q.query(
            "INSERT INTO group_members(group_id, user_id, role, status, display_name, joined_at) VALUES ($1, $2, 'owner', 'active', $3, now()) RETURNING id",
            [g.id, u.id, u.username],
          )
        ).rows[0];
        await activity(q, Number(g.id), Number(m.id), 'created', { name });
        return Number(g.id);
      });
      res.status(201).json({ id: groupId });
    }),
  );

  // ---------- one group ----------
  r.get(
    '/groups/:id',
    ah(async (req, res) => {
      const groupId = pid(req.params.id);
      const me = await member(db, groupId, uid(req), ['active', 'left']);
      const [members, expenses, shares, balances, settlements, inBudget] = await Promise.all([
        db.query(
          `SELECT gm.*, ${avatarUrlSql('gm.user_id')} AS avatar_url FROM group_members gm
           WHERE gm.group_id = $1 AND NOT (gm.status = 'invited' AND gm.user_id IS NULL) ORDER BY gm.role = 'owner' DESC, gm.id`,
          [groupId],
        ),
        db.query(
          `SELECT id, paid_by, amount, description, to_char(date, 'YYYY-MM-DD') AS date, split, created_by, created_at, updated_at
           FROM group_expenses WHERE group_id = $1 AND deleted_at IS NULL ORDER BY date DESC, id DESC LIMIT 300`,
          [groupId],
        ),
        db.query(
          `SELECT s.expense_id, s.member_id, s.share, s.weight FROM group_expense_shares s JOIN group_expenses e ON e.id = s.expense_id
           WHERE e.group_id = $1 AND e.deleted_at IS NULL`,
          [groupId],
        ),
        groupBalances(db, groupId),
        db.query(
          `SELECT s.id, s.from_member, s.to_member, s.amount, to_char(s.date, 'YYYY-MM-DD') AS date, s.note, s.created_by, s.confirmed_at,
             c.display_name AS recorded_by
           FROM group_settlements s LEFT JOIN group_members c ON c.id = s.created_by
           WHERE s.group_id = $1 AND s.deleted_at IS NULL ORDER BY s.confirmed_at IS NULL DESC, s.date DESC, s.id DESC LIMIT 200`,
          [groupId],
        ),
        // Which shared expenses I've already added my share of to my own budget
        db.query(
          `SELECT x.group_expense_id FROM expenses x JOIN group_expenses e ON e.id = x.group_expense_id
           WHERE x.user_id = $1 AND e.group_id = $2`,
          [uid(req), groupId],
        ),
      ]);
      const budgeted = new Set(inBudget.rows.map((x) => Number(x.group_expense_id)));
      const byExpense = new Map<number, { memberId: number; share: number; weight: number | null }[]>();
      for (const s of shares.rows) {
        const list = byExpense.get(Number(s.expense_id)) ?? [];
        list.push({ memberId: Number(s.member_id), share: Number(s.share), weight: s.weight === null ? null : Number(s.weight) });
        byExpense.set(Number(s.expense_id), list);
      }
      const active = me.status === 'active';
      res.json({
        group: { id: groupId, name: me.name, currency: me.currency },
        me: { memberId: me.id, role: me.role, status: me.status },
        members: members.rows.map((m) => mapMember(m, me.id, balances)),
        expenses: expenses.rows.map((e) => ({
          id: Number(e.id),
          paidBy: Number(e.paid_by),
          amount: Number(e.amount),
          description: e.description,
          date: e.date,
          split: e.split,
          createdBy: Number(e.created_by),
          edited: !!e.updated_at,
          shares: byExpense.get(Number(e.id)) ?? [],
          canEdit: active && (Number(e.created_by) === me.id || Number(e.paid_by) === me.id),
          inMyBudget: budgeted.has(Number(e.id)),
        })),
        settlements: settlements.rows.map((s) => ({
          id: Number(s.id),
          from: Number(s.from_member),
          to: Number(s.to_member),
          amount: Number(s.amount),
          date: s.date,
          note: s.note,
          recordedBy: Number(s.created_by),
          recordedByName: s.recorded_by as string,
          /** false = the payer says they paid; waiting for the person paid to confirm. */
          confirmed: !!s.confirmed_at,
          /** The person paid confirms ("Got it") or rejects a waiting payment. */
          canConfirm: active && !s.confirmed_at && Number(s.to_member) === me.id,
          // A waiting payment can be taken back by whoever recorded it; a confirmed one only by the person paid.
          canDelete: active && (s.confirmed_at ? Number(s.to_member) === me.id : Number(s.created_by) === me.id),
        })),
        sameCurrency: me.currency === (req.user!.currency || 'EGP'),
      });
    }),
  );

  r.put(
    '/groups/:id',
    ah(async (req, res) => {
      const groupId = pid(req.params.id);
      const { name } = schemas.groupName.parse(req.body);
      await db.tx(async (q) => {
        const me = await member(q, groupId, uid(req));
        if (me.role !== 'owner') throw new HttpError(403, 'Only the group owner can rename it.', 'forbidden');
        await q.query('UPDATE groups SET name = $2 WHERE id = $1', [groupId, name]);
        await activity(q, groupId, me.id, 'renamed', { from: me.name, to: name });
      });
      res.json({ ok: true });
    }),
  );

  // ---------- shared expenses ----------
  /** Checks payer and split members belong to the group; `allowed` = member ids that may appear besides active ones. */
  const checkPeople = async (q: Queryable, groupId: number, ids: number[], allowed: Set<number> = new Set()) => {
    const rows = (await q.query('SELECT id, status, user_id FROM group_members WHERE group_id = $1 AND id = ANY($2::bigint[])', [groupId, ids])).rows;
    const ok = new Set(rows.filter((m) => (m.status === 'active' && m.user_id !== null) || allowed.has(Number(m.id))).map((m) => Number(m.id)));
    if (ids.some((i) => !ok.has(i))) throw new HttpError(400, 'Pick people who are in this group.', 'bad_member');
  };
  const parseExpense = (body: unknown) => {
    const b = schemas.groupExpense.parse(body);
    const shares = splitAmount(b.amount, b.split, b.members);
    return { ...b, shares };
  };

  r.post(
    '/groups/:id/expenses',
    ah(async (req, res) => {
      const groupId = pid(req.params.id);
      const b = parseExpense(req.body);
      // 3.2.0: this month's (or week's) repeating bill, added from "Due: Rent · Add".
      const billRef = schemas.groupBillRef.parse((req.body as { bill?: unknown } | undefined)?.bill);
      const id = await db.tx(async (q) => {
        const me = await member(q, groupId, uid(req));
        const n = (await q.query('SELECT COUNT(*)::int AS n FROM group_expenses WHERE group_id = $1', [groupId])).rows[0].n;
        if (n >= GROUP_LIMITS.expensesPerGroup) throw new HttpError(409, 'This group has reached the limit for shared expenses.', 'limit');
        if (billRef) await claimBillDate(q, groupId, billRef, me, localToday(req));
        await checkPeople(q, groupId, [b.paidBy, ...b.shares.map((s) => s.memberId)]);
        const e = (
          await q.query(
            `INSERT INTO group_expenses(group_id, paid_by, amount, description, date, split, created_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
            [groupId, b.paidBy, b.amount, b.description, b.date, b.split, me.id],
          )
        ).rows[0];
        for (const s of b.shares) {
          await q.query('INSERT INTO group_expense_shares(expense_id, member_id, share, weight) VALUES ($1, $2, $3, $4)', [e.id, s.memberId, s.share, s.weight]);
        }
        if (billRef) await linkBillExpense(q, billRef, Number(e.id));
        await activity(q, groupId, me.id, 'expense_added', { expenseId: Number(e.id), amount: b.amount, description: b.description, ...(billRef ? { billId: billRef.id } : {}) });
        return Number(e.id);
      });
      res.status(201).json({ id });
    }),
  );

  /** The expense, if the signed-in member may change it (added it or paid it). */
  const editable = async (q: Queryable, groupId: number, expenseId: number, me: Membership) => {
    const e = (await q.query('SELECT * FROM group_expenses WHERE id = $1 AND group_id = $2 AND deleted_at IS NULL', [expenseId, groupId])).rows[0];
    if (!e) throw new HttpError(404, 'That shared expense was not found.', 'not_found');
    if (Number(e.created_by) !== me.id && Number(e.paid_by) !== me.id) {
      throw new HttpError(403, 'Only the person who added or paid this expense can change it.', 'forbidden');
    }
    return e;
  };

  r.put(
    '/groups/:id/expenses/:eid',
    ah(async (req, res) => {
      const groupId = pid(req.params.id);
      const expenseId = pid(req.params.eid);
      const b = parseExpense(req.body);
      await db.tx(async (q) => {
        const me = await member(q, groupId, uid(req));
        const e = await editable(q, groupId, expenseId, me);
        // People already in this expense (even if they've left since) can stay in it.
        const already = new Set<number>([Number(e.paid_by), ...(await q.query('SELECT member_id FROM group_expense_shares WHERE expense_id = $1', [expenseId])).rows.map((x) => Number(x.member_id))]);
        await checkPeople(q, groupId, [b.paidBy, ...b.shares.map((s) => s.memberId)], already);
        await q.query(
          'UPDATE group_expenses SET paid_by = $2, amount = $3, description = $4, date = $5, split = $6, updated_at = now() WHERE id = $1',
          [expenseId, b.paidBy, b.amount, b.description, b.date, b.split],
        );
        await q.query('DELETE FROM group_expense_shares WHERE expense_id = $1', [expenseId]);
        for (const s of b.shares) {
          await q.query('INSERT INTO group_expense_shares(expense_id, member_id, share, weight) VALUES ($1, $2, $3, $4)', [expenseId, s.memberId, s.share, s.weight]);
        }
        await syncBudgetShares(q, groupId, expenseId, b.shares, b.date);
        await activity(q, groupId, me.id, 'expense_edited', {
          expenseId,
          before: { amount: Number(e.amount), description: e.description, paidBy: Number(e.paid_by) },
          after: { amount: b.amount, description: b.description, paidBy: b.paidBy },
        });
      });
      res.json({ ok: true });
    }),
  );

  r.delete(
    '/groups/:id/expenses/:eid',
    ah(async (req, res) => {
      const groupId = pid(req.params.id);
      const expenseId = pid(req.params.eid);
      await db.tx(async (q) => {
        const me = await member(q, groupId, uid(req));
        const e = await editable(q, groupId, expenseId, me);
        await q.query('UPDATE group_expenses SET deleted_at = now() WHERE id = $1', [expenseId]);
        // Shares people added to their own budgets go with it (the bill no longer exists).
        await q.query('DELETE FROM expenses WHERE group_expense_id = $1', [expenseId]);
        await activity(q, groupId, me.id, 'expense_deleted', { expenseId, amount: Number(e.amount), description: e.description });
      });
      res.json({ ok: true });
    }),
  );

  // ---------- my share in my own budget (owner's decision: ask each time) ----------
  r.post(
    '/groups/:id/expenses/:eid/budget',
    ah(async (req, res) => {
      const groupId = pid(req.params.id);
      const expenseId = pid(req.params.eid);
      const { categoryId } = schemas.groupBudgetShare.parse(req.body);
      const u = uid(req);
      const id = await db.tx(async (q) => {
        const me = await member(q, groupId, u, ['active', 'left']);
        if (me.currency !== (req.user!.currency || 'EGP')) {
          throw new HttpError(400, 'This group uses another currency, so its amounts can’t go into your budget.', 'currency');
        }
        const e = (
          await q.query(
            `SELECT e.description, to_char(e.date, 'YYYY-MM-DD') AS date, s.share FROM group_expenses e
             JOIN group_expense_shares s ON s.expense_id = e.id AND s.member_id = $3
             WHERE e.id = $1 AND e.group_id = $2 AND e.deleted_at IS NULL`,
            [expenseId, groupId, me.id],
          )
        ).rows[0];
        if (!e || Number(e.share) <= 0) throw new HttpError(404, 'You have no share in that expense.', 'not_found');
        const cat = await q.query('SELECT 1 FROM categories WHERE id = $1 AND user_id = $2', [categoryId, u]);
        if (!cat.rows.length) throw new HttpError(400, 'Pick a valid category.');
        const have = await q.query('SELECT id FROM expenses WHERE user_id = $1 AND group_expense_id = $2', [u, expenseId]);
        if (have.rows.length) return Number(have.rows[0].id); // already in your budget
        await underLimit(q, 'expenses', u);
        const description = (e.description ? `${me.name}: ${e.description}` : me.name).slice(0, 200);
        return Number(
          (
            await q.query(
              'INSERT INTO expenses(user_id, date, category_id, description, amount, group_expense_id) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
              [u, e.date, categoryId, description, e.share, expenseId],
            )
          ).rows[0].id,
        );
      });
      res.status(201).json({ id });
    }),
  );

  // ---------- settling up ----------
  r.post(
    '/groups/:id/settlements',
    ah(async (req, res) => {
      const groupId = pid(req.params.id);
      const b = schemas.groupSettlement.parse(req.body);
      if (b.from === b.to) throw new HttpError(400, 'Pick two different people.');
      const allSettled = await db.tx(async (q) => {
        const me = await member(q, groupId, uid(req));
        // Either side of a payment can record it ("Mark as paid"); nobody records payments between two others.
        if (me.id !== b.from && me.id !== b.to) throw new HttpError(403, 'You can only record payments you made or received.', 'forbidden');
        const n = (await q.query('SELECT COUNT(*)::int AS n FROM group_settlements WHERE group_id = $1', [groupId])).rows[0].n;
        if (n >= GROUP_LIMITS.expensesPerGroup) throw new HttpError(409, 'This group has reached the limit for payments.', 'limit');
        const ok = (await q.query('SELECT COUNT(*)::int AS n FROM group_members WHERE group_id = $1 AND id = ANY($2::bigint[])', [groupId, [b.from, b.to]])).rows[0].n;
        if (ok !== 2) throw new HttpError(400, 'Pick people who are in this group.', 'bad_member');
        // Two-step (owner's choice): the payer's "I paid" waits for the person paid; if the person paid records it,
        // that is the confirmation.
        const confirmed = me.id === b.to;
        await q.query(
          `INSERT INTO group_settlements(group_id, from_member, to_member, amount, date, note, created_by, confirmed_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, ${confirmed ? 'now()' : 'NULL'})`,
          [groupId, b.from, b.to, b.amount, b.date, b.note, me.id],
        );
        await activity(q, groupId, me.id, confirmed ? 'settled' : 'payment_sent', { from: b.from, to: b.to, amount: b.amount });
        return { confirmed, all: confirmed && [...(await groupBalances(q, groupId)).values()].every((x) => x === 0) };
      });
      res.status(201).json({ ok: true, confirmed: allSettled.confirmed, allSettled: allSettled.all });
    }),
  );

  /** The person paid confirms a waiting payment ("Got it"); then it counts in everyone's balance. */
  r.post(
    '/groups/:id/settlements/:sid/confirm',
    ah(async (req, res) => {
      const groupId = pid(req.params.id);
      const sid = pid(req.params.sid);
      const allSettled = await db.tx(async (q) => {
        const me = await member(q, groupId, uid(req));
        const s = (await q.query('SELECT * FROM group_settlements WHERE id = $1 AND group_id = $2 AND deleted_at IS NULL FOR UPDATE', [sid, groupId])).rows[0];
        if (!s) throw new HttpError(404, 'That payment was not found.', 'not_found');
        if (Number(s.to_member) !== me.id) throw new HttpError(403, 'Only the person who was paid can confirm it.', 'forbidden');
        if (s.confirmed_at) return [...(await groupBalances(q, groupId)).values()].every((x) => x === 0);
        await q.query('UPDATE group_settlements SET confirmed_at = now() WHERE id = $1', [sid]);
        await activity(q, groupId, me.id, 'settled', { from: Number(s.from_member), to: Number(s.to_member), amount: Number(s.amount) });
        return [...(await groupBalances(q, groupId)).values()].every((x) => x === 0);
      });
      res.json({ ok: true, allSettled });
    }),
  );

  r.delete(
    '/groups/:id/settlements/:sid',
    ah(async (req, res) => {
      const groupId = pid(req.params.id);
      const sid = pid(req.params.sid);
      await db.tx(async (q) => {
        const me = await member(q, groupId, uid(req));
        const s = (await q.query('SELECT * FROM group_settlements WHERE id = $1 AND group_id = $2 AND deleted_at IS NULL', [sid, groupId])).rows[0];
        if (!s) throw new HttpError(404, 'That payment was not found.', 'not_found');
        // Waiting: the one who recorded it takes it back, or the person paid says it didn't arrive.
        // Confirmed: only the person paid can undo it (they confirmed it).
        const allowed = s.confirmed_at ? Number(s.to_member) === me.id : Number(s.created_by) === me.id || Number(s.to_member) === me.id;
        if (!allowed) throw new HttpError(403, 'Only the person who was paid can remove a confirmed payment.', 'forbidden');
        await q.query('UPDATE group_settlements SET deleted_at = now() WHERE id = $1', [sid]);
        await activity(q, groupId, me.id, s.confirmed_at ? 'settlement_removed' : 'payment_rejected', {
          from: Number(s.from_member),
          to: Number(s.to_member),
          amount: Number(s.amount),
        });
      });
      res.json({ ok: true });
    }),
  );

  // ---------- activity: who changed what ----------
  r.get(
    '/groups/:id/activity',
    ah(async (req, res) => {
      const groupId = pid(req.params.id);
      await member(db, groupId, uid(req), ['active', 'left']);
      const rows = (
        await db.query(
          `SELECT a.id, a.kind, a.detail, a.created_at, a.member_id, m.display_name FROM group_activity a
           LEFT JOIN group_members m ON m.id = a.member_id WHERE a.group_id = $1 ORDER BY a.id DESC LIMIT 100`,
          [groupId],
        )
      ).rows;
      res.json({
        activity: rows.map((a) => ({ id: Number(a.id), kind: a.kind, detail: a.detail, at: a.created_at, memberId: a.member_id === null ? null : Number(a.member_id), name: a.display_name ?? null })),
      });
    }),
  );

  // ---------- leaving ----------
  /** You can leave only when your balance is 0. An owner hands the group to the longest-standing member. */
  r.post(
    '/groups/:id/leave',
    ah(async (req, res) => {
      const groupId = pid(req.params.id);
      await db.tx(async (q) => {
        const me = await member(q, groupId, uid(req));
        if ((await groupBalances(q, groupId)).get(me.id)) throw new HttpError(409, 'Settle up first: you can leave when your balance here is 0.', 'not_settled');
        await q.query("UPDATE group_members SET status = 'left', left_at = now(), role = 'member' WHERE id = $1", [me.id]);
        if (me.role === 'owner') {
          const next = (
            await q.query("SELECT id FROM group_members WHERE group_id = $1 AND status = 'active' AND user_id IS NOT NULL ORDER BY joined_at, id LIMIT 1", [groupId])
          ).rows[0];
          if (next) await q.query("UPDATE group_members SET role = 'owner' WHERE id = $1", [next.id]);
          else await q.query('UPDATE groups SET archived_at = now() WHERE id = $1', [groupId]); // nobody left
        }
        await q.query('UPDATE group_invites SET revoked_at = now() WHERE group_id = $1 AND created_by = $2 AND revoked_at IS NULL', [groupId, uid(req)]);
        await activity(q, groupId, me.id, 'left');
      });
      res.json({ ok: true });
    }),
  );

  // ---------- invites by link/code (owner) ----------
  const owner = async (q: Queryable, groupId: number, userId: number) => {
    const me = await member(q, groupId, userId);
    if (me.role !== 'owner') throw new HttpError(403, 'Only the group owner can invite people.', 'forbidden');
    return me;
  };

  r.get(
    '/groups/:id/invites',
    ah(async (req, res) => {
      const groupId = pid(req.params.id);
      await owner(db, groupId, uid(req));
      const rows = (
        await db.query(
          `SELECT id, created_at, expires_at, uses FROM group_invites
           WHERE group_id = $1 AND revoked_at IS NULL AND expires_at > now() ORDER BY id DESC`,
          [groupId],
        )
      ).rows;
      const invited = (
        await db.query("SELECT id, display_name FROM group_members WHERE group_id = $1 AND status = 'invited' AND user_id IS NOT NULL ORDER BY id", [groupId])
      ).rows;
      res.json({
        links: rows.map((x) => ({ id: Number(x.id), createdAt: x.created_at, expiresAt: x.expires_at, uses: x.uses })),
        invited: invited.map((x) => ({ memberId: Number(x.id), name: x.display_name })),
      });
    }),
  );

  r.post(
    '/groups/:id/invites',
    ah(async (req, res) => {
      const groupId = pid(req.params.id);
      const out = await db.tx(async (q) => {
        const me = await owner(q, groupId, uid(req));
        // 3.0.0 Phase E: one live link per group. A new link replaces the old one (its code can't be shown again,
        // since only its hash is kept), so links don't pile up.
        await q.query('UPDATE group_invites SET revoked_at = now() WHERE group_id = $1 AND revoked_at IS NULL', [groupId]);
        const code = newResetCode();
        const row = (
          await q.query(
            `INSERT INTO group_invites(group_id, code_hash, created_by, expires_at) VALUES ($1, $2, $3, now() + make_interval(days => $4))
             RETURNING id, expires_at`,
            [groupId, sha256(normalizeCode(code)), uid(req), INVITE_DAYS],
          )
        ).rows[0];
        await activity(q, groupId, me.id, 'invite_link');
        return { id: Number(row.id), code, expiresAt: row.expires_at };
      });
      // The code is shown this once; only its hash is kept.
      res.status(201).json(out);
    }),
  );

  r.delete(
    '/groups/:id/invites/:iid',
    ah(async (req, res) => {
      const groupId = pid(req.params.id);
      const inviteId = pid(req.params.iid);
      await owner(db, groupId, uid(req));
      await db.query('UPDATE group_invites SET revoked_at = now() WHERE id = $1 AND group_id = $2 AND revoked_at IS NULL', [inviteId, groupId]);
      res.json({ ok: true });
    }),
  );

  // ---------- invites by exact username (owner); the other person accepts ----------
  r.post(
    '/groups/:id/members',
    ah(async (req, res) => {
      const groupId = pid(req.params.id);
      const { username } = schemas.groupInviteUser.parse(req.body);
      const out = await db.tx(async (q) => {
        const me = await owner(q, groupId, uid(req));
        // Exact username only (case doesn't matter): no search, no list of accounts, no emails.
        const who = (await q.query('SELECT id, username FROM users WHERE lower(username) = lower($1)', [username])).rows[0];
        if (!who) throw new HttpError(404, 'No account has that username. Check the spelling.', 'no_user');
        if (Number(who.id) === uid(req)) throw new HttpError(400, 'You are already in this group.');
        const cur = (await q.query('SELECT id, status FROM group_members WHERE group_id = $1 AND user_id = $2', [groupId, who.id])).rows[0];
        if (cur?.status === 'active') throw new HttpError(409, 'That person is already in this group.', 'already_member');
        if (cur?.status === 'invited') throw new HttpError(409, 'That person is already invited.', 'already_invited');
        await underMemberLimit(q, groupId);
        let memberId: number;
        if (cur) {
          await q.query("UPDATE group_members SET status = 'invited', invited_by = $2 WHERE id = $1", [cur.id, uid(req)]);
          memberId = Number(cur.id);
        } else {
          memberId = Number(
            (
              await q.query(
                "INSERT INTO group_members(group_id, user_id, role, status, display_name, invited_by) VALUES ($1, $2, 'member', 'invited', $3, $4) RETURNING id",
                [groupId, who.id, who.username, uid(req)],
              )
            ).rows[0].id,
          );
        }
        await activity(q, groupId, me.id, 'invited', { name: who.username });
        return { memberId, name: who.username as string };
      });
      res.status(201).json(out);
    }),
  );

  /** Owner takes back an invitation not accepted yet, or removes a member whose balance is 0. */
  r.delete(
    '/groups/:id/members/:mid',
    ah(async (req, res) => {
      const groupId = pid(req.params.id);
      const memberId = pid(req.params.mid);
      await db.tx(async (q) => {
        const me = await owner(q, groupId, uid(req));
        const m = (await q.query("SELECT id, left_at, status FROM group_members WHERE id = $1 AND group_id = $2 AND status IN ('invited', 'active')", [memberId, groupId])).rows[0];
        if (!m || m.id === undefined) throw new HttpError(404, 'That invitation was not found.', 'not_found');
        if (m.status === 'invited') return dropInvitation(q, Number(m.id), m.left_at);
        if (Number(m.id) === me.id) throw new HttpError(400, 'To leave your own group, use Leave group.');
        if ((await groupBalances(q, groupId)).get(Number(m.id))) throw new HttpError(409, 'Settle up first: you can remove someone when their balance is 0.', 'not_settled');
        await q.query("UPDATE group_members SET status = 'left', left_at = now() WHERE id = $1", [m.id]);
        await activity(q, groupId, me.id, 'removed', { memberId: Number(m.id) });
      });
      res.json({ ok: true });
    }),
  );

  /** An unanswered invitation goes away; someone who had left before goes back to "left" (their amounts stay). */
  const dropInvitation = (q: Queryable, memberId: number, leftAt: unknown) =>
    leftAt
      ? q.query("UPDATE group_members SET status = 'left', invited_by = NULL WHERE id = $1", [memberId])
      : q.query('DELETE FROM group_members WHERE id = $1', [memberId]);

  r.post(
    '/groups/:id/accept',
    ah(async (req, res) => {
      const groupId = pid(req.params.id);
      await db.tx(async (q) => {
        const me = await member(q, groupId, uid(req), ['invited']);
        await q.query("UPDATE group_members SET status = 'active', joined_at = now(), left_at = NULL, display_name = $2 WHERE id = $1", [me.id, req.user!.username]);
        await activity(q, groupId, me.id, 'joined');
      });
      res.json({ ok: true, id: groupId });
    }),
  );

  r.post(
    '/groups/:id/decline',
    ah(async (req, res) => {
      const groupId = pid(req.params.id);
      await db.tx(async (q) => {
        const me = await member(q, groupId, uid(req), ['invited']);
        const m = (await q.query('SELECT left_at FROM group_members WHERE id = $1', [me.id])).rows[0];
        await dropInvitation(q, me.id, m.left_at);
      });
      res.json({ ok: true });
    }),
  );

  // ---------- joining with a link/code ----------
  const findInvite = async (q: Queryable, raw: unknown) => {
    const code = schemas.inviteCode.safeParse(raw);
    if (!code.success) throw BAD_INVITE();
    const row = (
      await q.query(
        `SELECT i.id, i.group_id, g.name FROM group_invites i JOIN groups g ON g.id = i.group_id
         WHERE i.code_hash = $1 AND i.revoked_at IS NULL AND i.expires_at > now() AND g.archived_at IS NULL`,
        [sha256(normalizeCode(code.data))],
      )
    ).rows[0];
    if (!row) throw BAD_INVITE();
    return { inviteId: Number(row.id), groupId: Number(row.group_id), name: row.name as string };
  };

  r.get(
    '/invites/:code',
    ah(async (req, res) => {
      const inv = await findInvite(db, req.params.code);
      const [count, mine] = await Promise.all([
        db.query("SELECT COUNT(*)::int AS n FROM group_members WHERE group_id = $1 AND status = 'active' AND user_id IS NOT NULL", [inv.groupId]),
        db.query("SELECT 1 FROM group_members WHERE group_id = $1 AND user_id = $2 AND status = 'active'", [inv.groupId, uid(req)]),
      ]);
      res.json({ groupId: inv.groupId, name: inv.name, members: count.rows[0].n, alreadyMember: mine.rows.length > 0 });
    }),
  );

  r.post(
    '/invites/:code/join',
    ah(async (req, res) => {
      const u = req.user!;
      const groupId = await db.tx(async (q) => {
        const inv = await findInvite(q, req.params.code);
        const cur = (await q.query('SELECT id, status FROM group_members WHERE group_id = $1 AND user_id = $2', [inv.groupId, u.id])).rows[0];
        if (cur?.status === 'active') return inv.groupId;
        if (cur?.status !== 'invited') {
          await underGroupLimit(q, u.id); // an invited one already counts
          await underMemberLimit(q, inv.groupId);
        }
        let memberId: number;
        if (cur) {
          await q.query("UPDATE group_members SET status = 'active', joined_at = now(), left_at = NULL, display_name = $2 WHERE id = $1", [cur.id, u.username]);
          memberId = Number(cur.id);
        } else {
          memberId = Number(
            (
              await q.query(
                "INSERT INTO group_members(group_id, user_id, role, status, display_name, joined_at) VALUES ($1, $2, 'member', 'active', $3, now()) RETURNING id",
                [inv.groupId, u.id, u.username],
              )
            ).rows[0].id,
          );
        }
        await q.query('UPDATE group_invites SET uses = uses + 1 WHERE id = $1', [inv.inviteId]);
        await activity(q, inv.groupId, memberId, 'joined', { by: 'link' });
        return inv.groupId;
      });
      res.json({ id: groupId });
    }),
  );

  return r;
}
