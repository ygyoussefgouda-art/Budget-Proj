/** 4.2.0: delete several expenses, or move them to one category, in one request; Undo; other accounts untouched. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createPgliteDb, type Db } from '../src/db.js';
import { migrate } from '../src/migrate.js';

const here = path.dirname(fileURLToPath(import.meta.url));
let db: Db;
let app: ReturnType<typeof createApp>;
const today = new Date().toISOString().slice(0, 10);
const month = today.slice(0, 7);

beforeAll(async () => {
  db = await createPgliteDb();
  await migrate(db, path.join(here, '..', 'migrations'));
  app = createApp(db, { requireEmail: false, strongPasswords: false, csrfHeader: false, starterCategories: false });
}, 60_000);
afterAll(async () => {
  await db?.close();
});

async function user(username: string) {
  const a = request.agent(app);
  await a.post('/api/auth/signup').send({ username, password: 'long-enough-pass' }).expect(201);
  const food = (await a.post('/api/categories').send({ name: 'Food', month }).expect(201)).body.id as number;
  const fun = (await a.post('/api/categories').send({ name: 'Fun', month }).expect(201)).body.id as number;
  const add = async (amount: number, categoryId = food) =>
    (await a.post('/api/expenses?force=1').send({ date: today, categoryId, amount }).expect(201)).body.id as number;
  return { a, food, fun, add };
}
const list = async (a: request.Agent) => (await a.get('/api/expenses').expect(200)).body.items as { id: number; categoryId: number }[];

describe('bulk expense actions', () => {
  it('deletes several at once and Undo brings each back', async () => {
    const { a, add } = await user('bulk.del');
    const ids = [await add(100), await add(200), await add(300)];
    const r = await a.post('/api/expenses/bulk-delete').send({ ids: ids.slice(0, 2) }).expect(200);
    expect(r.body.undo).toHaveLength(2);
    expect((await list(a)).map((e) => e.id)).toEqual([ids[2]]);
    for (const u of r.body.undo) await a.post(`/api/undo/${u}`).expect(200);
    expect((await list(a)).map((e) => e.id).sort()).toEqual([...ids].sort());
  });

  it('moves several to one category and reports where each was', async () => {
    const { a, food, fun, add } = await user('bulk.move');
    const x = await add(100, food);
    const y = await add(200, fun);
    const r = await a.post('/api/expenses/bulk-category').send({ ids: [x, y], categoryId: fun }).expect(200);
    expect(r.body.moved).toEqual(expect.arrayContaining([{ id: x, from: food }, { id: y, from: fun }]));
    expect((await list(a)).every((e) => e.categoryId === fun)).toBe(true);
  });

  it("never touches another account's expenses or categories", async () => {
    const me = await user('bulk.me');
    const other = await user('bulk.other');
    const theirs = await other.add(500);
    await me.a.post('/api/expenses/bulk-delete').send({ ids: [theirs] }).expect(404);
    await me.a.post('/api/expenses/bulk-category').send({ ids: [theirs], categoryId: me.fun }).expect(404);
    const mine = await me.add(100);
    await me.a.post('/api/expenses/bulk-category').send({ ids: [mine], categoryId: other.fun }).expect(400);
    // A mixed list only acts on the caller's own rows.
    await me.a.post('/api/expenses/bulk-delete').send({ ids: [mine, theirs] }).expect(200);
    expect(await list(other.a)).toHaveLength(1);
    expect(await list(me.a)).toHaveLength(0);
  });

  it('refuses an empty or oversized list', async () => {
    const { a, fun } = await user('bulk.bad');
    await a.post('/api/expenses/bulk-delete').send({ ids: [] }).expect(400);
    await a.post('/api/expenses/bulk-category').send({ ids: Array.from({ length: 301 }, (_, i) => i + 1), categoryId: fun }).expect(400);
  });
});
