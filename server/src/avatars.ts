import express, { Router, type Request } from 'express';
import type { Db, Queryable } from './db.js';
import { ah, HttpError } from './http.js';
import { sniffReceipt } from './receipts.js';
import { id as idSchema } from './validation.js';

/**
 * Profile pictures. The app crops and shrinks the photo to a small square before upload, so the cap is low.
 * One picture per account (the table's primary key is user_id), so there is no collection to cap in limits.ts.
 */
export const AVATAR_MAX_BYTES = 400 * 1024;

/** SQL for the picture's address, or NULL without one; `uid` is the SQL expression for the account id. */
export const avatarUrlSql = (uid: string) =>
  `(SELECT '/api/users/' || ${uid} || '/avatar?v=' || floor(extract(epoch FROM av.updated_at) * 1000)::bigint
    FROM user_avatars av WHERE av.user_id = ${uid})`;

/**
 * Who may see `target`'s picture: the account itself, an accepted friend, or someone who is (or was) in a group
 * with it and can still open that group. Nobody else, so pictures can't be collected by guessing account ids.
 */
export async function canSeeAvatar(q: Queryable, viewer: number, target: number): Promise<boolean> {
  if (viewer === target) return true;
  const r = await q.query(
    `SELECT 1 WHERE EXISTS (
       SELECT 1 FROM friendships f WHERE f.status = 'accepted'
         AND LEAST(f.requester, f.addressee) = LEAST($1::bigint, $2::bigint)
         AND GREATEST(f.requester, f.addressee) = GREATEST($1::bigint, $2::bigint)
     ) OR EXISTS (
       SELECT 1 FROM group_members a JOIN group_members b ON b.group_id = a.group_id
       WHERE a.user_id = $1 AND a.status IN ('active', 'left') AND b.user_id = $2
     )`,
    [viewer, target],
  );
  return r.rows.length > 0;
}

export function avatarRoutes(db: Db): Router {
  const r = Router();
  const uid = (req: Request) => req.user!.id;

  r.put(
    '/me/avatar',
    express.raw({ type: () => true, limit: AVATAR_MAX_BYTES }),
    ah(async (req, res) => {
      const body = req.body as Buffer;
      if (!Buffer.isBuffer(body) || body.length === 0) throw new HttpError(400, 'The file is empty.');
      const mime = sniffReceipt(body);
      if (!mime || mime === 'application/pdf') throw new HttpError(415, 'A profile picture must be a photo (JPEG, PNG or WebP).', 'bad_file_type');
      const row = (
        await db.query(
          `INSERT INTO user_avatars(user_id, mime, size, data) VALUES ($1, $2, $3, $4)
           ON CONFLICT (user_id) DO UPDATE SET mime = EXCLUDED.mime, size = EXCLUDED.size, data = EXCLUDED.data, updated_at = now()
           RETURNING floor(extract(epoch FROM updated_at) * 1000)::bigint AS v`,
          [uid(req), mime, body.length, body],
        )
      ).rows[0];
      // Built here: a subquery in RETURNING can't see the row just written. Same shape as avatarUrlSql.
      res.json({ avatarUrl: `/api/users/${uid(req)}/avatar?v=${Number(row.v)}` });
    }),
  );

  r.delete(
    '/me/avatar',
    ah(async (req, res) => {
      await db.query('DELETE FROM user_avatars WHERE user_id = $1', [uid(req)]);
      res.status(204).end();
    }),
  );

  r.get(
    '/users/:id/avatar',
    ah(async (req, res) => {
      const target = idSchema.parse(req.params.id);
      // The same answer for "no picture" and "not allowed": nothing tells a stranger an account exists.
      const gone = () => new HttpError(404, 'No profile picture.');
      if (!(await canSeeAvatar(db, uid(req), target))) throw gone();
      const row = (await db.query('SELECT mime, data FROM user_avatars WHERE user_id = $1', [target])).rows[0];
      if (!row) throw gone();
      const data = Buffer.from(row.data as Uint8Array);
      res.setHeader('Content-Type', row.mime);
      res.setHeader('Content-Length', String(data.length));
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader('Content-Disposition', 'inline');
      res.end(data);
    }),
  );

  return r;
}
