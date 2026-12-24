/**
 * 4.2.2 bank statement import, and the category memory it shares with (4.3.0) payment drafts.
 *
 * The statement file is read in the app; only the rows the user ticked are sent here. Each row carries an
 * `importKey` (the app's hash of the row), so the same file imported twice adds nothing. A whole import can be
 * undone. "This shop is Food" is learned whenever an imported or found payment is saved with a category.
 */
import { Router } from 'express';
import { entryAccount } from './accounts.js';
import type { Db, Queryable } from './db.js';
import { addDays } from './dates.js';
import { ah, HttpError } from './http.js';
import { LIMITS, underLimit } from './limits.js';
import { repeatPattern } from './repeats.js';
import { id, schemas } from './validation.js';

/** A shop/description reduced to what repeats: lower-case, no digits, card or reference numbers, or punctuation. */
export const merchantPattern = (s: string) =>
  repeatPattern(s)
    .replace(/[0-9٠-٩۰-۹]+/g, ' ')
    .replace(/[#*:/\\|,.()\[\]{}_+=-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);

/** One category id (or null) per description: a learned rule first, then the latest expense with the same text. */
export async function categorizeMany(q: Queryable, u: number, items: string[]): Promise<(number | null)[]> {
  const patterns = items.map(merchantPattern);
  if (!patterns.some(Boolean)) return items.map(() => null);
  const rules = (await q.query('SELECT pattern, category_id FROM merchant_rules WHERE user_id = $1 ORDER BY hits DESC, updated_at DESC', [u])).rows as {
    pattern: string;
    category_id: number;
  }[];
  const exact = new Map(rules.map((r) => [r.pattern, Number(r.category_id)]));
  // The user's own history: the latest category used for each description in the past year.
  const since = addDays(new Date().toISOString().slice(0, 10), -366);
  const hist = new Map<string, number>();
  const rows = (
    await q.query(
      `SELECT description, category_id FROM expenses WHERE user_id = $1 AND date >= $2 AND btrim(description) <> ''
       ORDER BY date DESC, id DESC LIMIT 5000`,
      [u, since],
    )
  ).rows as { description: string; category_id: number }[];
  for (const r of rows) {
    const p = merchantPattern(r.description);
    if (p && !hist.has(p)) hist.set(p, Number(r.category_id));
  }
  return patterns.map((p) => {
    if (!p) return null;
    const direct = exact.get(p) ?? hist.get(p);
    if (direct !== undefined) return direct;
    // "pos purchase carrefour maadi" also matches a rule learned as "carrefour": the longest rule inside it wins.
    let best: { len: number; cat: number } | null = null;
    for (const r of rules) {
      if (r.pattern.length >= 4 && r.pattern.length > (best?.len ?? 0) && ` ${p} `.includes(` ${r.pattern} `)) best = { len: r.pattern.length, cat: Number(r.category_id) };
    }
    return best?.cat ?? null;
  });
}

/** Remember that this description belongs to this category (never fails the save it came with). */
export async function learnRule(q: Queryable, u: number, description: string, categoryId: number) {
  const p = merchantPattern(description);
  if (!p) return;
  const known = await q.query('SELECT 1 FROM merchant_rules WHERE user_id = $1 AND pattern = $2', [u, p]);
  if (!known.rows.length) {
    const n = (await q.query('SELECT COUNT(*)::int AS n FROM merchant_rules WHERE user_id = $1', [u])).rows[0].n as number;
    if (n >= LIMITS.merchant_rules) return;
  }
  await q.query(
    `INSERT INTO merchant_rules(user_id, pattern, category_id) VALUES ($1, $2, $3)
     ON CONFLICT (user_id, pattern) DO UPDATE SET category_id = EXCLUDED.category_id, hits = merchant_rules.hits + 1, updated_at = now()`,
    [u, p, categoryId],
  );
}

export function importRoutes(db: Db): Router {
  const r = Router();
  const uid = (req: { user?: { id: number } }) => req.user!.id;

  r.post(
    '/categorize',
    ah(async (req, res) => {
      const b = schemas.categorize.parse(req.body);
      res.json({ categories: await categorizeMany(db, uid(req), b.items) });
    }),
  );

  // For each row: "imported" (this exact row is already in), "maybe" (something with the same date and amount
  // is, e.g. logged by hand) or "new"; plus a suggested category for money going out.
  r.post(
    '/imports/preview',
    ah(async (req, res) => {
      const b = schemas.importPreview.parse(req.body);
      const u = uid(req);
      const keys = b.rows.map((x) => x.importKey);
      const known = new Set(
        (
          await db.query(
            `SELECT import_key FROM expenses WHERE user_id = $1 AND import_key = ANY($2::text[])
             UNION SELECT import_key FROM incomes WHERE user_id = $1 AND import_key = ANY($2::text[])`,
            [u, keys],
          )
        ).rows.map((x) => x.import_key as string),
      );
      const dates = b.rows.map((x) => x.date).sort();
      const from = dates[0];
      const to = dates[dates.length - 1];
      // How many entries already exist per date + amount (each one can explain one statement row).
      const count = async (table: 'expenses' | 'incomes') => {
        const m = new Map<string, number>();
        const rows = (await db.query(`SELECT date, amount FROM ${table} WHERE user_id = $1 AND date BETWEEN $2 AND $3 AND import_key IS NULL`, [u, from, to])).rows;
        for (const x of rows) m.set(`${x.date}|${x.amount}`, (m.get(`${x.date}|${x.amount}`) ?? 0) + 1);
        return m;
      };
      const have = { expense: await count('expenses'), income: await count('incomes') };
      const cats = await categorizeMany(db, u, b.rows.map((x) => (x.kind === 'expense' ? x.description : '')));
      const rows = b.rows.map((x, i) => {
        if (known.has(x.importKey)) return { status: 'imported' as const, categoryId: cats[i] };
        const k = `${x.date}|${x.amount}`;
        const left = have[x.kind].get(k) ?? 0;
        if (left > 0) {
          have[x.kind].set(k, left - 1);
          return { status: 'maybe' as const, categoryId: cats[i] };
        }
        return { status: 'new' as const, categoryId: cats[i] };
      });
      res.json({ rows });
    }),
  );

  r.post(
    '/imports',
    ah(async (req, res) => {
      const b = schemas.importRows.parse(req.body);
      const u = uid(req);
      const out = await db.tx(async (q) => {
        const acc = await entryAccount(q, u, b.accountId);
        const expenses = b.rows.filter((x) => x.kind === 'expense');
        const incomes = b.rows.filter((x) => x.kind === 'income');
        if (expenses.some((x) => !x.categoryId)) throw new HttpError(400, 'Pick a category for every expense.');
        const catIds = [...new Set(expenses.map((x) => x.categoryId!))];
        if (catIds.length) {
          const mine = (await q.query('SELECT id FROM categories WHERE user_id = $1 AND id = ANY($2::bigint[])', [u, catIds])).rows.length;
          if (mine !== catIds.length) throw new HttpError(400, 'Pick a valid category.');
        }
        await underLimit(q, 'import_batches', u);
        if (expenses.length) await underLimit(q, 'expenses', u, expenses.length);
        if (incomes.length) await underLimit(q, 'incomes', u, incomes.length);
        const batch = (await q.query('INSERT INTO import_batches(user_id, account_id, source) VALUES ($1, $2, $3) RETURNING id', [u, acc, b.source])).rows[0].id as number;
        let added = 0;
        for (const x of expenses) {
          const ins = await q.query(
            `INSERT INTO expenses(user_id, date, category_id, description, amount, account_id, import_batch_id, import_key)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
             ON CONFLICT (user_id, import_key) WHERE import_key IS NOT NULL DO NOTHING RETURNING id`,
            [u, x.date, x.categoryId, x.description, x.amount, acc, batch, x.importKey],
          );
          if (ins.rows.length) {
            added++;
            await learnRule(q, u, x.description, x.categoryId!);
          }
        }
        for (const x of incomes) {
          const ins = await q.query(
            `INSERT INTO incomes(user_id, date, amount, description, account_id, import_batch_id, import_key)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             ON CONFLICT (user_id, import_key) WHERE import_key IS NOT NULL DO NOTHING RETURNING id`,
            [u, x.date, x.amount, x.description, acc, batch, x.importKey],
          );
          if (ins.rows.length) added++;
        }
        if (!added) {
          await q.query('DELETE FROM import_batches WHERE id = $1', [batch]);
          return { batchId: null, added, skipped: b.rows.length };
        }
        await q.query('UPDATE import_batches SET rows = $2 WHERE id = $1', [batch, added]);
        return { batchId: batch, added, skipped: b.rows.length - added };
      });
      res.status(out.added ? 201 : 200).json(out);
    }),
  );

  // The last imports, newest first, with how many of their rows are still there.
  r.get(
    '/imports',
    ah(async (req, res) => {
      const rows = (
        await db.query(
          `SELECT b.id, b.source, b.account_id, b.created_at,
             (SELECT COUNT(*)::int FROM expenses e WHERE e.import_batch_id = b.id) AS expenses,
             (SELECT COUNT(*)::int FROM incomes i WHERE i.import_batch_id = b.id) AS incomes
           FROM import_batches b WHERE b.user_id = $1 ORDER BY b.id DESC LIMIT 10`,
          [uid(req)],
        )
      ).rows;
      res.json({
        imports: rows.map((x) => ({
          id: Number(x.id),
          source: x.source as string,
          accountId: x.account_id == null ? null : Number(x.account_id),
          createdAt: x.created_at,
          expenses: x.expenses as number,
          incomes: x.incomes as number,
        })),
      });
    }),
  );

  // Undo a whole import: removes only what that import added (asked first in the app).
  r.delete(
    '/imports/:id',
    ah(async (req, res) => {
      const u = uid(req);
      const bid = id.parse(req.params.id);
      const out = await db.tx(async (q) => {
        const b = await q.query('SELECT 1 FROM import_batches WHERE id = $1 AND user_id = $2', [bid, u]);
        if (!b.rows.length) throw new HttpError(404, 'Import not found.');
        const e = await q.query('DELETE FROM expenses WHERE user_id = $1 AND import_batch_id = $2', [u, bid]);
        const i = await q.query('DELETE FROM incomes WHERE user_id = $1 AND import_batch_id = $2', [u, bid]);
        await q.query('DELETE FROM import_batches WHERE id = $1 AND user_id = $2', [bid, u]);
        return { removed: (e.rowCount ?? 0) + (i.rowCount ?? 0) };
      });
      res.json(out);
    }),
  );

  return r;
}
