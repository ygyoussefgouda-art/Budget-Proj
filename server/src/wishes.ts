/**
 * 4.1.5 "Can I afford it?" wishlist: things the user wants, with a price. An optional think-it-over date
 * (`wait_until`) holds the "buy it" decision for a few days. Whether it fits the budget is worked out in the
 * web app from the month's numbers it already has; the server only keeps the list.
 */
import { Router } from 'express';
import type { Db, Row } from './db.js';
import { ah, HttpError } from './http.js';
import { underLimit } from './limits.js';
import { id as idSchema, schemas } from './validation.js';

export const mapWish = (r: Row) => ({
  id: r.id as number,
  name: r.name as string,
  price: r.price as number,
  note: r.note as string,
  waitUntil: (r.wait_until as string | null) ?? null,
  createdAt: r.created_at as string,
});

export function wishRoutes(db: Db): Router {
  const r = Router();
  const uid = (req: { user?: { id: number } }) => req.user!.id;
  const pid = (v: unknown) => idSchema.parse(v);

  r.get(
    '/wishes',
    ah(async (req, res) => {
      const rows = (await db.query('SELECT * FROM wishes WHERE user_id = $1 ORDER BY id', [uid(req)])).rows;
      res.json({ wishes: rows.map(mapWish) });
    }),
  );

  r.post(
    '/wishes',
    ah(async (req, res) => {
      const b = schemas.wish.parse(req.body);
      const u = uid(req);
      const row = await db.tx(async (q) => {
        await underLimit(q, 'wishes', u);
        return (
          await q.query('INSERT INTO wishes(user_id, name, price, note, wait_until) VALUES ($1, $2, $3, $4, $5) RETURNING *', [
            u,
            b.name,
            b.price,
            b.note,
            b.waitUntil,
          ])
        ).rows[0];
      });
      res.status(201).json(mapWish(row));
    }),
  );

  r.put(
    '/wishes/:id',
    ah(async (req, res) => {
      const b = schemas.wish.parse(req.body);
      const row = (
        await db.query('UPDATE wishes SET name = $3, price = $4, note = $5, wait_until = $6 WHERE id = $1 AND user_id = $2 RETURNING *', [
          pid(req.params.id),
          uid(req),
          b.name,
          b.price,
          b.note,
          b.waitUntil,
        ])
      ).rows[0];
      if (!row) throw new HttpError(404, 'Not found.');
      res.json(mapWish(row));
    }),
  );

  r.delete(
    '/wishes/:id',
    ah(async (req, res) => {
      const out = await db.query('DELETE FROM wishes WHERE id = $1 AND user_id = $2', [pid(req.params.id), uid(req)]);
      if (!out.rowCount) throw new HttpError(404, 'Not found.');
      res.json({ ok: true });
    }),
  );

  return r;
}
