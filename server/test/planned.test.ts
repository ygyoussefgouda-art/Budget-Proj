/** 3.11.0 planned expenses: plan ahead, then on the day add it (with the real amount) or say it didn't happen. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { addDays, serverToday } from '../src/dates.js';
import { createPgliteDb, type Db } from '../src/db.js';
import { LIMITS } from '../src/limits.js';
import { migrate } from '../src/migrate.js';

const here = path.dirname(fileURLToPath(import.meta.url));
let db: Db;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  db = await createPgliteDb();
  await migrate(db, path.join(here, '..', 'migrations'));
  app = createApp(db, { requireEmail: false, strongPasswords: false, csrfHeader: false, starterCategories: false, signupLimit: 100 });
}, 60_000);
afterAll(async () => {
  await db?.close();
});

// "Today" is the server's date; the phone may move it by one day with X-Local-Date, which is how "the day" arrives here.
const today = () => serverToday();
const tomorrow = () => addDays(today(), 1);

async function account(username: string) {
  const a = request.agent(app);
  await a.post('/api/auth/signup').send({ username, password: 'long-enough-pass' }).expect(201);
  const cat = (await a.post('/api/categories').send({ name: 'Health', month: today().slice(0, 7) }).expect(201)).body.id as number;
  return { a, cat };
}
const plan = (a: request.Agent, body: object) => a.post('/api/planned').send(body);
const stateOn = async (a: request.Agent, date: string) =>
  (await a.get(`/api/state?month=${date.slice(0, 7)}`).set('X-Local-Date', date).expect(200)).body;

describe('planned expenses', () => {
  it('only takes days after today, and lists what is planned', async () => {
    const { a, cat } = await account('pl.dates');
    await plan(a, { date: today(), categoryId: cat, amount: 50000 }).expect(400);
    await plan(a, { date: addDays(today(), -3), categoryId: cat, amount: 50000 }).expect(400);
    const p = (await plan(a, { date: tomorrow(), categoryId: cat, amount: 50000, description: 'Dentist' }).expect(201)).body;
    expect(p).toMatchObject({ date: tomorrow(), amount: 50000, categoryId: cat, description: 'Dentist' });
    expect((await a.get('/api/planned').expect(200)).body.planned.map((x: { id: number }) => x.id)).toEqual([p.id]);
    // Not due yet: no prompt today, and it can't be answered early.
    expect((await stateOn(a, today())).plannedDue).toEqual([]);
    await a.post(`/api/planned/${p.id}/add`).send({ amount: 100 }).expect(409);
    await a.post(`/api/planned/${p.id}/skip`).expect(409);
  });

  it('on the day: asks, adds it with the real amount dated that day, and only once', async () => {
    const { a, cat } = await account('pl.add');
    const p = (await plan(a, { date: tomorrow(), categoryId: cat, amount: 50000, description: 'Dentist' }).expect(201)).body;
    const s = await stateOn(a, tomorrow());
    expect(s.plannedDue).toEqual([{ id: p.id, date: tomorrow(), amount: 50000, categoryId: cat, description: 'Dentist', accountId: null }]);

    const e = (await a.post(`/api/planned/${p.id}/add`).set('X-Local-Date', tomorrow()).send({ amount: 42000 }).expect(201)).body;
    expect(e).toMatchObject({ date: tomorrow(), amount: 42000, categoryId: cat, description: 'Dentist' });
    await a.post(`/api/planned/${p.id}/add`).set('X-Local-Date', tomorrow()).send({ amount: 42000 }).expect(409);
    const after = await stateOn(a, tomorrow());
    expect(after.plannedDue).toEqual([]);
    expect(after.expenses.filter((x: { amount: number }) => x.amount === 42000)).toHaveLength(1);
    expect((await a.get('/api/planned').expect(200)).body.planned).toEqual([]);
  });

  it("didn't happen: gone without an expense; edit and cancel before the day", async () => {
    const { a, cat } = await account('pl.skip');
    const p = (await plan(a, { date: tomorrow(), categoryId: cat, amount: 30000 }).expect(201)).body;
    await a.post(`/api/planned/${p.id}/skip`).set('X-Local-Date', tomorrow()).expect(200);
    const s = await stateOn(a, tomorrow());
    expect(s.plannedDue).toEqual([]);
    expect(s.expenses).toEqual([]);

    const q = (await plan(a, { date: tomorrow(), categoryId: cat, amount: 30000 }).expect(201)).body;
    const edited = (await a.put(`/api/planned/${q.id}`).send({ date: addDays(today(), 5), categoryId: cat, amount: 35000, description: 'Car' }).expect(200)).body;
    expect(edited).toMatchObject({ date: addDays(today(), 5), amount: 35000, description: 'Car' });
    await a.delete(`/api/planned/${q.id}`).expect(204);
    await a.delete(`/api/planned/${q.id}`).expect(404);
  });

  it("is private to the account, and a category with open plans can't be deleted", async () => {
    const ann = await account('pl.ann');
    const bob = await account('pl.bob');
    const p = (await plan(ann.a, { date: tomorrow(), categoryId: ann.cat, amount: 1000 }).expect(201)).body;
    await plan(bob.a, { date: tomorrow(), categoryId: ann.cat, amount: 1000 }).expect(400); // not bob's category
    expect((await bob.a.get('/api/planned').expect(200)).body.planned).toEqual([]);
    await bob.a.put(`/api/planned/${p.id}`).send({ date: tomorrow(), categoryId: bob.cat, amount: 1 }).expect(404);
    await bob.a.delete(`/api/planned/${p.id}`).expect(404);
    await bob.a.post(`/api/planned/${p.id}/add`).set('X-Local-Date', tomorrow()).send({ amount: 1 }).expect(409);
    await bob.a.post(`/api/planned/${p.id}/skip`).set('X-Local-Date', tomorrow()).expect(409);
    await ann.a.delete(`/api/categories/${ann.cat}`).expect(400);
  });

  it('caps plans per account, and backups keep the open ones', async () => {
    const { a, cat } = await account('pl.cap');
    const uid = (await a.get('/api/auth/me').expect(200)).body.user.id as number;
    await db.query(
      `INSERT INTO planned_expenses(user_id, category_id, due_date, amount)
       SELECT $1, $2, $3, 100 FROM generate_series(1, $4)`,
      [uid, cat, tomorrow(), LIMITS.planned_expenses - 1],
    );
    await plan(a, { date: tomorrow(), categoryId: cat, amount: 100 }).expect(201);
    const full = await plan(a, { date: tomorrow(), categoryId: cat, amount: 100 }).expect(409);
    expect(full.body.code).toBe('limit');

    await db.query('DELETE FROM planned_expenses WHERE user_id = $1', [uid]);
    await plan(a, { date: tomorrow(), categoryId: cat, amount: 7700, description: 'Gift' }).expect(201);
    const backup = (await a.get('/api/backup').expect(200)).body;
    expect(backup.tables.planned_expenses).toHaveLength(1);
    await db.query('DELETE FROM planned_expenses WHERE user_id = $1', [uid]);
    await a.post('/api/backup/restore').send({ password: 'long-enough-pass', backup }).expect(200);
    const back = (await a.get('/api/planned').expect(200)).body.planned;
    expect(back).toHaveLength(1);
    expect(back[0]).toMatchObject({ date: tomorrow(), amount: 7700, description: 'Gift' });
  });
});
