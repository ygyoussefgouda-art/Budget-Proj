/** 3.11 profile pictures: upload, replace, remove, and who may see them (self, friends, group members only). */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { AVATAR_MAX_BYTES } from '../src/avatars.js';
import { createPgliteDb, type Db } from '../src/db.js';
import { migrate } from '../src/migrate.js';

const here = path.dirname(fileURLToPath(import.meta.url));
let db: Db;
let app: ReturnType<typeof createApp>;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const PDF = Buffer.from('%PDF-1.4 not a photo');

beforeAll(async () => {
  db = await createPgliteDb();
  await migrate(db, path.join(here, '..', 'migrations'));
  app = createApp(db, { requireEmail: false, strongPasswords: false, csrfHeader: false, starterCategories: false, signupLimit: 100 });
}, 60_000);
afterAll(async () => {
  await db?.close();
});

async function account(username: string) {
  const a = request.agent(app);
  const id = (await a.post('/api/auth/signup').send({ username, password: 'long-enough-pass' }).expect(201)).body.user.id as number;
  return { a, id };
}
const put = (a: request.Agent, body: Buffer, type = 'image/png') => a.put('/api/me/avatar').set('Content-Type', type).send(body);

describe('profile pictures', () => {
  it('upload, show on the account, replace (new address), remove', async () => {
    const ann = await account('ann.av');
    expect((await ann.a.get('/api/auth/me').expect(200)).body.user.avatarUrl).toBeNull();
    await ann.a.get(`/api/users/${ann.id}/avatar`).expect(404);

    const first = (await put(ann.a, PNG).expect(200)).body.avatarUrl as string;
    expect(first).toMatch(new RegExp(`^/api/users/${ann.id}/avatar\\?v=\\d+$`));
    expect((await ann.a.get('/api/auth/me').expect(200)).body.user.avatarUrl).toBe(first);
    const img = await ann.a.get(first).expect(200);
    expect(img.headers['content-type']).toBe('image/png');
    expect(img.headers['cache-control']).toContain('no-store');
    expect(img.headers['content-security-policy']).toContain('sandbox');
    expect(Buffer.from(img.body).equals(PNG)).toBe(true);

    const second = (await put(ann.a, JPEG, 'image/jpeg').expect(200)).body.avatarUrl as string;
    expect(second).not.toBe(first);
    expect((await ann.a.get(second).expect(200)).headers['content-type']).toBe('image/jpeg');

    await ann.a.delete('/api/me/avatar').expect(204);
    await ann.a.delete('/api/me/avatar').expect(204); // removing nothing is harmless
    expect((await ann.a.get('/api/auth/me').expect(200)).body.user.avatarUrl).toBeNull();
    await ann.a.get(`/api/users/${ann.id}/avatar`).expect(404);
  });

  it('only photos, never PDFs or other files, and small ones', async () => {
    const bo = await account('bo.av');
    await put(bo.a, PDF, 'application/pdf').expect(415);
    await put(bo.a, Buffer.from('hello'), 'image/png').expect(415); // the bytes decide, not the label
    await put(bo.a, Buffer.alloc(0)).expect(400);
    const big = Buffer.concat([PNG, Buffer.alloc(AVATAR_MAX_BYTES)]);
    await put(bo.a, big).expect(413);
    await request(app).put('/api/me/avatar').set('Content-Type', 'image/png').send(PNG).expect(401);
  });

  it('friends and group members see it; strangers and pending requests do not', async () => {
    const ann = await account('ann.vis');
    const bob = await account('bob.vis');
    const cy = await account('cy.vis');
    const dee = await account('dee.vis');
    const url = (await put(ann.a, PNG).expect(200)).body.avatarUrl as string;

    // A stranger gets the same 404 as "no picture"
    await cy.a.get(url).expect(404);

    // Pending friend request: not yet
    await ann.a.post('/api/friends').send({ username: 'bob.vis' }).expect(201);
    await bob.a.get(url).expect(404);
    expect((await bob.a.get('/api/friends').expect(200)).body.incoming[0].avatarUrl).toBeNull();
    const inc = (await bob.a.get('/api/friends').expect(200)).body.incoming[0];
    await bob.a.post(`/api/friends/${inc.id}/accept`).expect(200);
    await bob.a.get(url).expect(200);
    expect((await bob.a.get('/api/friends').expect(200)).body.friends[0]).toEqual(expect.objectContaining({ username: 'ann.vis', avatarUrl: url }));

    // Unfriended: gone again
    const f = (await bob.a.get('/api/friends').expect(200)).body.friends[0];
    await bob.a.delete(`/api/friends/${f.id}`).expect(200);
    await bob.a.get(url).expect(404);

    // Groups: an invited person can't see members yet; once in, they can
    const { id: gid } = (await ann.a.post('/api/groups').send({ name: 'Pics' }).expect(201)).body;
    await ann.a.post(`/api/groups/${gid}/members`).send({ username: 'cy.vis' }).expect(201);
    await cy.a.get(url).expect(404);
    const invited = (await cy.a.get('/api/groups').expect(200)).body;
    expect(invited.groups).toEqual([]);
    expect(invited.invitations[0].people).toBeUndefined();
    await cy.a.post(`/api/groups/${gid}/accept`).expect(200);
    await cy.a.get(url).expect(200);
    // 6.1.0: the list of groups shows the members' pictures too
    const listed = (await cy.a.get('/api/groups').expect(200)).body.groups.find((g: { id: number }) => g.id === gid);
    expect(listed.people.map((p: { name: string; avatarUrl: string | null }) => [p.name, p.avatarUrl])).toEqual([['ann.vis', url], ['cy.vis', null]]);
    const members = (await cy.a.get(`/api/groups/${gid}`).expect(200)).body.members;
    expect(members.find((m: { name: string }) => m.name === 'ann.vis').avatarUrl).toBe(url);
    expect(members.find((m: { name: string }) => m.name === 'cy.vis').avatarUrl).toBeNull();
    // 6.1.9: a person's colour comes from who they are, so it is the same in every group (and in Friends)
    expect(members.find((m: { name: string }) => m.name === 'ann.vis').tone).toBe(ann.id % 6);
    expect(listed.people.map((p: { tone: number }) => p.tone)).toEqual([ann.id % 6, cy.id % 6]);

    // Someone in no shared group or friendship still can't
    await dee.a.get(url).expect(404);
  });

  it('is deleted with the account', async () => {
    const gone = await account('gone.av');
    await put(gone.a, PNG).expect(200);
    await gone.a.post('/api/auth/delete-account').send({ password: 'long-enough-pass' }).expect(204);
    expect((await db.query('SELECT 1 FROM user_avatars WHERE user_id = $1', [gone.id])).rows).toHaveLength(0);
  });
});
