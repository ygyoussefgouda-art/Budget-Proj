/** 4.1.5: a goal's "reach it by" date, the wishlist, and "Looks like it repeats" suggestions. */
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
const TODAY = new Date().toISOString().slice(0, 10);
/** The month `k` months before this one, as 'YYYY-MM'. Expenses go on the 1st, so none is in the future. */
const ym = (k: number) => {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - k);
  return d.toISOString().slice(0, 7);
};
const PASSWORD = 'long-enough-pass';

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
  await a.post('/api/auth/signup').send({ username, password: PASSWORD }).expect(201);
  const food = (await a.post('/api/categories').send({ name: 'Food', month: '2026-06' }).expect(201)).body.id as number;
  const add = (date: string, amount: number, description: string, categoryId = food) =>
    a.post('/api/expenses?force=1').send({ date, categoryId, amount, description }).expect(201);
  const suggestions = async () =>
    (await a.get('/api/recurring/suggestions').set('X-Local-Date', TODAY).expect(200)).body.suggestions as { pattern: string; amount: number; day: number; months: number }[];
  return { a, food, add, suggestions };
}

describe('goal date', () => {
  it('saves, changes and clears the date, and other accounts cannot touch it', async () => {
    const { a } = await user('v415.goal');
    const id = (await a.post('/api/goals').send({ name: 'Laptop', target: 3_000_000, targetDate: '2027-03-01' }).expect(201)).body.id;
    const goal = async () => ((await a.get('/api/state?month=2026-06').expect(200)).body.goals as { id: number; targetDate: string | null }[]).find((g) => g.id === id)!;
    expect((await goal()).targetDate).toBe('2027-03-01');
    await a.put(`/api/goals/${id}`).send({ name: 'Laptop', target: 3_000_000, targetDate: null }).expect(200);
    expect((await goal()).targetDate).toBeNull();
    // A goal without the field (older apps) keeps working.
    await a.post('/api/goals').send({ name: 'Old app', target: 1000 }).expect(201);
    await a.post('/api/goals').send({ name: 'Bad', target: 1000, targetDate: 'soon' }).expect(400);
  });
});

describe('wishlist', () => {
  it('adds, edits and deletes, scoped to the account', async () => {
    const { a } = await user('v415.wish');
    const other = await user('v415.wish2');
    const w = (await a.post('/api/wishes').send({ name: 'Headphones', price: 250_000, waitUntil: '2026-06-23' }).expect(201)).body;
    expect(w).toMatchObject({ name: 'Headphones', price: 250_000, note: '', waitUntil: '2026-06-23' });
    await a.put(`/api/wishes/${w.id}`).send({ name: 'Headphones', price: 200_000, note: 'on sale', waitUntil: null }).expect(200);
    expect((await a.get('/api/wishes').expect(200)).body.wishes).toMatchObject([{ id: w.id, price: 200_000, note: 'on sale', waitUntil: null }]);
    expect((await other.a.get('/api/wishes').expect(200)).body.wishes).toEqual([]);
    await other.a.put(`/api/wishes/${w.id}`).send({ name: 'Mine', price: 1 }).expect(404);
    await other.a.delete(`/api/wishes/${w.id}`).expect(404);
    await a.post('/api/wishes').send({ name: '', price: 100 }).expect(400);
    await a.post('/api/wishes').send({ name: 'Free', price: 0 }).expect(400);
    await a.delete(`/api/wishes/${w.id}`).expect(200);
    expect((await a.get('/api/wishes').expect(200)).body.wishes).toEqual([]);
  });
});

describe('looks like it repeats', () => {
  it('suggests a monthly payment, not a frequent or one-off one, and stops after a rule or "Not recurring"', async () => {
    const { a, food, add, suggestions } = await user('v415.rep');
    for (const k of [3, 2, 1, 0]) await add(`${ym(k)}-01`, 15_000, 'Netflix');
    for (const k of [2, 1, 0]) await add(`${ym(k)}-01`, 50_000, '  gym ');
    for (const k of [3, 2, 1]) for (const d of ['03', '10', '17']) await add(`${ym(k)}-${d}`, 3_000, 'Coffee'); // too often
    await add(`${ym(0)}-01`, 99_000, 'Shoes'); // once
    for (const [k, v] of [[2, 10_000], [1, 20_000], [0, 10_000]] as const) await add(`${ym(k)}-01`, v, 'Taxi'); // amounts too different
    for (const k of [6, 5, 4]) await add(`${ym(k)}-01`, 8_000, 'Old app'); // not lately

    const s = await suggestions();
    expect(s.map((x) => x.pattern)).toEqual(['gym', 'netflix']);
    expect(s[1]).toMatchObject({ amount: 15_000, day: 1, months: 4 });

    await a.post('/api/recurring').set('X-Local-Date', TODAY).send({ categoryId: food, amount: 15_000, description: 'netflix', day: 1 }).expect(201);
    await a.post('/api/recurring/suggestions/dismiss').send({ pattern: 'Gym' }).expect(200);
    expect(await suggestions()).toEqual([]);

    // Another account sees nothing of this.
    expect(await (await user('v415.rep2')).suggestions()).toEqual([]);
  });

  it('backs up and restores goal dates, wishes and "Not recurring"', async () => {
    const { a } = await user('v415.bak');
    await a.post('/api/goals').send({ name: 'Trip', target: 500_000, targetDate: '2026-12-01' }).expect(201);
    await a.post('/api/wishes').send({ name: 'Bike', price: 400_000, waitUntil: '2026-06-27' }).expect(201);
    await a.post('/api/recurring/suggestions/dismiss').send({ pattern: 'rent' }).expect(200);
    const backup = (await a.get('/api/backup').expect(200)).body;
    await a.post('/api/wishes').send({ name: 'Extra', price: 1 }).expect(201);
    await a.post('/api/backup/restore').send({ password: PASSWORD, backup }).expect(200);
    expect((await a.get('/api/wishes').expect(200)).body.wishes).toMatchObject([{ name: 'Bike', price: 400_000, waitUntil: '2026-06-27' }]);
    const goals = (await a.get('/api/state?month=2026-06').expect(200)).body.goals as { name: string; targetDate: string | null }[];
    expect(goals).toMatchObject([{ name: 'Trip', targetDate: '2026-12-01' }]);
    expect(backup.tables.recurring_dismissals).toEqual([{ pattern: 'rent' }]);
  });
});
