/**
 * 3.0.0 Phase D (docs/PLAN-3.0.md, Part 3): friends, linked loans and loan requests between friends.
 *
 * - Friends: a request by exact username; the other person accepts (owner's decision: request + accept).
 * - Linked loans: a loan entry with `link_id` is ONE record both friends see. It belongs to whoever wrote it
 *   (`user_id`); the other friend reads it with the direction flipped and the writer's username as the person.
 *   Only the writer can change or delete it. Nothing is copied, so the two sides can't drift apart.
 * - Loan requests: ask a friend → they approve or decline → they send the money and tap "I sent it" (with an
 *   optional transfer screenshot) → it becomes a linked loan on both sides → you confirm it arrived.
 * - Inbox: what needs your attention, for in-app notifications (there is no push server).
 * Everything here is visible only to the two accounts involved.
 */
import express, { Router, type Request } from 'express';
import type { Db, Queryable, Row } from './db.js';
import { localToday } from './dates.js';
import { billsDueFor } from './groupBills.js';
import { ah, HttpError } from './http.js';
import { underLimit } from './limits.js';
import { checkReceiptRoom, RECEIPT_MAX_BYTES, sniffReceipt } from './receipts.js';
import { mapLoan } from './repo.js';
import { id as idSchema, schemas } from './validation.js';
import { avatarUrlSql } from './avatars.js';

export const FRIEND_LIMITS = { friends: 200, openRequests: 20 } as const;

/** The friend's username when `a` and `b` are accepted friends, else an error. */
export async function friendName(q: Queryable, me: number, friendId: number): Promise<string> {
  const r = await q.query(
    `SELECT u.username FROM friendships f JOIN users u ON u.id = $2
     WHERE f.status = 'accepted' AND LEAST(f.requester, f.addressee) = LEAST($1::bigint, $2::bigint) AND GREATEST(f.requester, f.addressee) = GREATEST($1::bigint, $2::bigint)`,
    [me, friendId],
  );
  if (!r.rows[0]) throw new HttpError(400, 'Pick someone from your friends.', 'not_friends');
  return r.rows[0].username as string;
}

/** The loan link between two accounts (made the first time it's needed). */
export async function linkFor(q: Queryable, a: number, b: number): Promise<number> {
  const [low, high] = a < b ? [a, b] : [b, a];
  await q.query('INSERT INTO loan_links(user_low, user_high) VALUES ($1, $2) ON CONFLICT (user_low, user_high) DO NOTHING', [low, high]);
  return Number((await q.query('SELECT id FROM loan_links WHERE user_low = $1 AND user_high = $2', [low, high])).rows[0].id);
}

/**
 * Every loan entry this account sees: its own, plus friends' entries on a shared link, flipped to this side
 * ("Omar lent to you" = "you borrowed from Omar").
 */
export async function loansFor(q: Queryable, u: number) {
  const [own, theirs] = await Promise.all([
    q.query("SELECT * FROM loan_entries WHERE user_id = $1 ORDER BY date, id", [u]),
    q.query(
      `SELECT l.*, w.username AS writer FROM loan_entries l
       JOIN loan_links k ON k.id = l.link_id JOIN users w ON w.id = l.user_id
       WHERE l.user_id <> $1 AND (k.user_low = $1 OR k.user_high = $1)`,
      [u],
    ),
  ]);
  const flipped = theirs.rows.map((r) => ({
    ...mapLoan({ ...r, direction: r.direction === 'lent' ? 'borrowed' : 'lent', person: r.writer, expense_id: null }),
    linked: { mine: false },
  }));
  const mine = own.rows.map((r) => ({ ...mapLoan(r), linked: r.link_id ? { mine: true } : null }));
  return [...mine, ...flipped].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : Number(a.id) - Number(b.id)));
}

/**
 * Before an account is deleted: friends keep their side of every linked loan as their own plain entries (the
 * deleted account's entries are copied to them, flipped), and groups it owned pass to the longest-standing member.
 */
export async function beforeAccountDelete(q: Queryable, userId: number, username: string) {
  const rows = (
    await q.query(
      `SELECT l.*, CASE WHEN k.user_low = $1 THEN k.user_high ELSE k.user_low END AS other
       FROM loan_entries l JOIN loan_links k ON k.id = l.link_id WHERE l.user_id = $1`,
      [userId],
    )
  ).rows;
  for (const r of rows) {
    await q.query(
      'INSERT INTO loan_entries(user_id, date, person, direction, kind, amount, note) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [r.other, r.date, username, r.direction === 'lent' ? 'borrowed' : 'lent', r.kind, r.amount, r.note],
    );
  }
  const owned = (await q.query("SELECT group_id FROM group_members WHERE user_id = $1 AND role = 'owner' AND status = 'active'", [userId])).rows;
  for (const g of owned) {
    const next = (
      await q.query(
        "SELECT id FROM group_members WHERE group_id = $1 AND status = 'active' AND user_id IS NOT NULL AND user_id <> $2 ORDER BY joined_at, id LIMIT 1",
        [g.group_id, userId],
      )
    ).rows[0];
    if (next) await q.query("UPDATE group_members SET role = 'owner' WHERE id = $1", [next.id]);
  }
  await q.query("UPDATE group_members SET role = 'member' WHERE user_id = $1", [userId]);
}

const mapRequest = (r: Row, me: number) => ({
  id: Number(r.id),
  incoming: Number(r.lender) === me, // someone asks me
  friendId: Number(Number(r.lender) === me ? r.borrower : r.lender),
  friend: r.friend as string,
  amount: Number(r.amount),
  note: r.note as string,
  status: r.status as string,
  reason: r.reason as string,
  hasProof: !!r.has_proof,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export function friendRoutes(db: Db): Router {
  const r = Router();
  const uid = (req: Request) => req.user!.id;
  const pid = (v: unknown) => idSchema.parse(v);

  // ---------- friends ----------
  r.get(
    '/friends',
    ah(async (req, res) => {
      const u = uid(req);
      const rows = (
        await db.query(
          `SELECT f.id, f.status, f.requester, f.created_at, f.accepted_at, o.id AS other_id, o.username,
             CASE WHEN f.status = 'accepted' THEN ${avatarUrlSql('o.id')} END AS avatar_url
           FROM friendships f JOIN users o ON o.id = CASE WHEN f.requester = $1 THEN f.addressee ELSE f.requester END
           WHERE f.requester = $1 OR f.addressee = $1 ORDER BY o.username`,
          [u],
        )
      ).rows;
      // 3.11: friends' pictures (pending requests show the initial only: they can't load the picture yet)
      const pick = (x: Row) => ({ id: Number(x.id), userId: Number(x.other_id), username: x.username as string, avatarUrl: (x.avatar_url as string | null) ?? null });
      res.json({
        friends: rows.filter((x) => x.status === 'accepted').map(pick),
        incoming: rows.filter((x) => x.status === 'pending' && Number(x.requester) !== u).map(pick),
        outgoing: rows.filter((x) => x.status === 'pending' && Number(x.requester) === u).map(pick),
      });
    }),
  );

  r.post(
    '/friends',
    ah(async (req, res) => {
      const { username } = schemas.friendRequest.parse(req.body);
      const u = uid(req);
      const out = await db.tx(async (q) => {
        const who = (await q.query('SELECT id, username FROM users WHERE lower(username) = lower($1)', [username])).rows[0];
        if (!who) throw new HttpError(404, 'No account has that username. Check the spelling.', 'no_user');
        if (Number(who.id) === u) throw new HttpError(400, 'That is your own username.');
        const cur = (
          await q.query('SELECT * FROM friendships WHERE LEAST(requester, addressee) = LEAST($1::bigint, $2::bigint) AND GREATEST(requester, addressee) = GREATEST($1::bigint, $2::bigint)', [u, who.id])
        ).rows[0];
        if (cur?.status === 'accepted') throw new HttpError(409, 'You are already friends.', 'already_friends');
        if (cur && Number(cur.requester) === u) throw new HttpError(409, 'You already sent them a request.', 'already_requested');
        if (cur) {
          // They had asked you already: asking back accepts.
          await q.query("UPDATE friendships SET status = 'accepted', accepted_at = now() WHERE id = $1", [cur.id]);
          return { status: 'accepted', username: who.username as string };
        }
        const n = (await q.query('SELECT COUNT(*)::int AS n FROM friendships WHERE requester = $1 OR addressee = $1', [u])).rows[0].n;
        if (n >= FRIEND_LIMITS.friends) throw new HttpError(409, 'You have reached the limit for friends.', 'limit');
        await q.query('INSERT INTO friendships(requester, addressee) VALUES ($1, $2)', [u, who.id]);
        return { status: 'pending', username: who.username as string };
      });
      res.status(201).json(out);
    }),
  );

  r.post(
    '/friends/:id/accept',
    ah(async (req, res) => {
      const up = await db.query("UPDATE friendships SET status = 'accepted', accepted_at = now() WHERE id = $1 AND addressee = $2 AND status = 'pending'", [
        pid(req.params.id),
        uid(req),
      ]);
      if (!up.rowCount) throw new HttpError(404, 'That friend request was not found.', 'not_found');
      res.json({ ok: true });
    }),
  );

  /** Decline a request, take back your own, or unfriend. Past linked loans stay (they're money records). */
  r.delete(
    '/friends/:id',
    ah(async (req, res) => {
      const d = await db.query('DELETE FROM friendships WHERE id = $1 AND (requester = $2 OR addressee = $2)', [pid(req.params.id), uid(req)]);
      if (!d.rowCount) throw new HttpError(404, 'That friend request was not found.', 'not_found');
      res.json({ ok: true });
    }),
  );

  // ---------- loan requests ----------
  const SELECT_REQ = `SELECT r.*, o.username AS friend, EXISTS (SELECT 1 FROM loan_proofs p WHERE p.request_id = r.id) AS has_proof
    FROM loan_requests r JOIN users o ON o.id = CASE WHEN r.lender = $1 THEN r.borrower ELSE r.lender END`;

  r.get(
    '/loan-requests',
    ah(async (req, res) => {
      const u = uid(req);
      const rows = (await db.query(`${SELECT_REQ} WHERE r.lender = $1 OR r.borrower = $1 ORDER BY r.updated_at DESC LIMIT 100`, [u])).rows;
      res.json({ requests: rows.map((x) => mapRequest(x, u)) });
    }),
  );

  /** One request the signed-in account is part of, locked for the change. */
  const mine = async (q: Queryable, id: number, u: number) => {
    const row = (await q.query(`${SELECT_REQ} WHERE r.id = $2 AND (r.lender = $1 OR r.borrower = $1) FOR UPDATE OF r`, [u, id])).rows[0];
    if (!row) throw new HttpError(404, 'That loan request was not found.', 'not_found');
    return row;
  };
  const step = async (q: Queryable, id: number, status: string, extra: Record<string, unknown> = {}) => {
    const cols = Object.keys(extra);
    await q.query(
      `UPDATE loan_requests SET status = $2, updated_at = now()${cols.map((c, i) => `, ${c} = $${i + 3}`).join('')} WHERE id = $1`,
      [id, status, ...cols.map((c) => extra[c])],
    );
  };
  const wrong = () => new HttpError(409, 'This request has already moved on. Pull to refresh.', 'stale');

  r.post(
    '/loan-requests',
    ah(async (req, res) => {
      const b = schemas.loanRequest.parse(req.body);
      const u = uid(req);
      const id = await db.tx(async (q) => {
        await friendName(q, u, b.friendId);
        const open = (await q.query("SELECT COUNT(*)::int AS n FROM loan_requests WHERE borrower = $1 AND status IN ('requested', 'approved', 'sent')", [u])).rows[0].n;
        if (open >= FRIEND_LIMITS.openRequests) throw new HttpError(409, 'You have too many open loan requests.', 'limit');
        return Number((await q.query('INSERT INTO loan_requests(borrower, lender, amount, note) VALUES ($1, $2, $3, $4) RETURNING id', [u, b.friendId, b.amount, b.note])).rows[0].id);
      });
      res.status(201).json({ id });
    }),
  );

  r.post(
    '/loan-requests/:id/cancel',
    ah(async (req, res) => {
      await db.tx(async (q) => {
        const x = await mine(q, pid(req.params.id), uid(req));
        if (Number(x.borrower) !== uid(req)) throw new HttpError(403, 'Only the person who asked can cancel it.', 'forbidden');
        if (!['requested', 'approved'].includes(x.status)) throw wrong();
        await step(q, Number(x.id), 'cancelled');
      });
      res.json({ ok: true });
    }),
  );

  r.post(
    '/loan-requests/:id/answer',
    ah(async (req, res) => {
      const b = schemas.loanAnswer.parse(req.body);
      await db.tx(async (q) => {
        const x = await mine(q, pid(req.params.id), uid(req));
        if (Number(x.lender) !== uid(req)) throw new HttpError(403, 'Only the friend you asked can answer.', 'forbidden');
        if (x.status !== 'requested') throw wrong();
        await step(q, Number(x.id), b.approve ? 'approved' : 'declined', { reason: b.reason });
      });
      res.json({ ok: true });
    }),
  );

  /** The lender sent the money: it becomes a linked loan both see ("Owed to me" / "I owe"). */
  r.post(
    '/loan-requests/:id/sent',
    ah(async (req, res) => {
      const u = uid(req);
      const loan = await db.tx(async (q) => {
        const x = await mine(q, pid(req.params.id), u);
        if (Number(x.lender) !== u) throw new HttpError(403, 'Only the friend you asked can say they sent it.', 'forbidden');
        if (x.status !== 'approved') throw wrong();
        await underLimit(q, 'loan_entries', u);
        const link = await linkFor(q, u, Number(x.borrower));
        const row = (
          await q.query(
            `INSERT INTO loan_entries(user_id, date, person, direction, kind, amount, note, link_id)
             VALUES ($1, $2, $3, 'lent', 'principal', $4, $5, $6) RETURNING *`,
            [u, localToday(req), x.friend, x.amount, x.note || '', link],
          )
        ).rows[0];
        await step(q, Number(x.id), 'sent', { loan_entry_id: row.id });
        return row;
      });
      res.json({ ok: true, loan: { ...mapLoan(loan), linked: { mine: true } } });
    }),
  );

  r.post(
    '/loan-requests/:id/received',
    ah(async (req, res) => {
      await db.tx(async (q) => {
        const x = await mine(q, pid(req.params.id), uid(req));
        if (Number(x.borrower) !== uid(req)) throw new HttpError(403, 'Only the person who asked can confirm it arrived.', 'forbidden');
        if (x.status !== 'sent') throw wrong();
        await step(q, Number(x.id), 'received');
      });
      res.json({ ok: true });
    }),
  );

  /** "It didn't arrive": back to approved, and the linked loan made by "I sent it" goes away. */
  r.post(
    '/loan-requests/:id/not-received',
    ah(async (req, res) => {
      await db.tx(async (q) => {
        const x = await mine(q, pid(req.params.id), uid(req));
        if (Number(x.borrower) !== uid(req)) throw new HttpError(403, 'Only the person who asked can say it did not arrive.', 'forbidden');
        if (x.status !== 'sent') throw wrong();
        if (x.loan_entry_id) await q.query('DELETE FROM loan_entries WHERE id = $1 AND user_id = $2', [x.loan_entry_id, x.lender]);
        await step(q, Number(x.id), 'approved', { loan_entry_id: null });
      });
      res.json({ ok: true });
    }),
  );

  // ---------- transfer screenshot (e.g. shared from InstaPay) ----------
  r.put(
    '/loan-requests/:id/proof',
    express.raw({ type: () => true, limit: RECEIPT_MAX_BYTES }),
    ah(async (req, res) => {
      const u = uid(req);
      const body = req.body as Buffer;
      if (!Buffer.isBuffer(body) || body.length === 0) throw new HttpError(400, 'The file is empty.');
      const mime = sniffReceipt(body);
      if (!mime || mime === 'application/pdf') throw new HttpError(415, 'The screenshot must be a photo (JPEG, PNG or WebP).', 'bad_file_type');
      await db.tx(async (q) => {
        const x = await mine(q, pid(req.params.id), u);
        if (!['approved', 'sent', 'received'].includes(x.status)) throw new HttpError(409, 'Attach the screenshot once the request is approved.', 'stale');
        await checkReceiptRoom(q, u, body.length);
        await q.query(
          `INSERT INTO loan_proofs(request_id, user_id, mime, size, data) VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (request_id) DO UPDATE SET user_id = EXCLUDED.user_id, mime = EXCLUDED.mime, size = EXCLUDED.size, data = EXCLUDED.data, created_at = now()`,
          [x.id, u, mime, body.length, body],
        );
        await q.query('UPDATE loan_requests SET updated_at = now() WHERE id = $1', [x.id]);
      });
      res.json({ ok: true, mime, size: body.length });
    }),
  );

  r.get(
    '/loan-requests/:id/proof',
    ah(async (req, res) => {
      const u = uid(req);
      const row = (
        await db.query(
          `SELECT p.mime, p.data FROM loan_proofs p JOIN loan_requests r ON r.id = p.request_id
           WHERE p.request_id = $1 AND (r.lender = $2 OR r.borrower = $2)`,
          [pid(req.params.id), u],
        )
      ).rows[0];
      if (!row) throw new HttpError(404, 'This request has no screenshot.', 'not_found');
      const data = Buffer.from(row.data as Uint8Array);
      res.setHeader('Content-Type', row.mime);
      res.setHeader('Content-Length', String(data.length));
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
      res.setHeader('Content-Disposition', 'inline');
      res.end(data);
    }),
  );

  // ---------- inbox: what needs your attention (for in-app notifications) ----------
  r.get(
    '/inbox',
    ah(async (req, res) => {
      const u = uid(req);
      const [friends, loans, groups, payments] = await Promise.all([
        db.query(
          `SELECT f.id, f.status, f.requester, f.accepted_at, o.username FROM friendships f
           JOIN users o ON o.id = CASE WHEN f.requester = $1 THEN f.addressee ELSE f.requester END
           WHERE (f.addressee = $1 AND f.status = 'pending') OR (f.requester = $1 AND f.status = 'accepted' AND f.accepted_at > now() - interval '14 days')`,
          [u],
        ),
        db.query(`${SELECT_REQ} WHERE (r.lender = $1 OR r.borrower = $1) AND r.updated_at > now() - interval '30 days'`, [u]),
        db.query(
          `SELECT g.id, g.name FROM group_members m JOIN groups g ON g.id = m.group_id
           WHERE m.user_id = $1 AND m.status = 'invited' AND g.archived_at IS NULL`,
          [u],
        ),
        // Group payments waiting for me to confirm ("Got it")
        db.query(
          `SELECT s.id, s.amount, g.id AS group_id, g.name AS group_name, f.display_name AS from_name
           FROM group_settlements s JOIN groups g ON g.id = s.group_id
           JOIN group_members t ON t.id = s.to_member JOIN group_members f ON f.id = s.from_member
           WHERE t.user_id = $1 AND t.status = 'active' AND s.confirmed_at IS NULL AND s.deleted_at IS NULL`,
          [u],
        ),
      ]);
      const items: { key: string; kind: string; name: string; amount?: number; id: number; action: boolean; group?: string }[] = [];
      // 3.2.0: repeating group bills I pay that are due (Add / Skip in the group)
      for (const b of await billsDueFor(db, u, localToday(req))) {
        items.push({ key: `gb:${b.billId}:${b.date}`, kind: 'bill_due', name: b.description, amount: b.amount, id: b.groupId, group: b.groupName, action: true });
      }
      for (const p of payments.rows) {
        items.push({ key: `gp:${p.id}`, kind: 'payment_sent', name: p.from_name, amount: Number(p.amount), id: Number(p.group_id), group: p.group_name, action: true });
      }
      for (const f of friends.rows) {
        if (f.status === 'pending') items.push({ key: `fr:${f.id}`, kind: 'friend_request', name: f.username, id: Number(f.id), action: true });
        else items.push({ key: `fa:${f.id}`, kind: 'friend_accepted', name: f.username, id: Number(f.id), action: false });
      }
      for (const x of loans.rows) {
        const lender = Number(x.lender) === u;
        const base = { name: x.friend as string, amount: Number(x.amount), id: Number(x.id) };
        if (lender && x.status === 'requested') items.push({ key: `la:${x.id}`, kind: 'loan_asked', ...base, action: true });
        if (lender && x.status === 'approved') items.push({ key: `lp:${x.id}`, kind: 'loan_to_send', ...base, action: true });
        if (!lender && x.status === 'approved') items.push({ key: `lo:${x.id}`, kind: 'loan_approved', ...base, action: false });
        if (!lender && x.status === 'declined') items.push({ key: `ld:${x.id}`, kind: 'loan_declined', ...base, action: false });
        if (!lender && x.status === 'sent') items.push({ key: `ls:${x.id}`, kind: 'loan_sent', ...base, action: true });
      }
      for (const g of groups.rows) items.push({ key: `gi:${g.id}`, kind: 'group_invite', name: g.name, id: Number(g.id), action: true });
      res.json({ items });
    }),
  );

  return r;
}
