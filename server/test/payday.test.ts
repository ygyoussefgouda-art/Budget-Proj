/** 6.1.2 "Save on payday": which goals ask, when, and that one answer counts once. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { periodStart } from '../src/dates.js';
import { createPgliteDb, type Db } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { paydayDoneOnSwitch, paydayDue } from '../src/payday.js';

const here = path.dirname(fileURLToPath(import.meta.url));
let db: Db;
let app: ReturnType<typeof createApp>;
const TODAY = new Date().toISOString().slice(0, 10);
const MONTH = TODAY.slice(0, 7);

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
  a.set('X-Local-Date', TODAY);
  await a.post('/api/auth/signup').send({ username, password: 'long-enough-pass' }).expect(201);
  const state = async () => (await a.get(`/api/state?month=${MONTH}`).expect(200)).body;
  const goal = async (body: object) => (await a.post('/api/goals').send({ name: 'Laptop', target: 100_000, monthly: 50_000, askPayday: true, ...body }).expect(201)).body.id as number;
  /** As if the switch was turned on, or last answered, long ago: this month's payday is waiting. */
  const waiting = (id: number) => db.query("UPDATE goals SET payday_done = '2020-01-01' WHERE id = $1", [id]);
  return { a, state, goal, waiting };
}

describe('when it asks', () => {
  const g = { id: 1, name: 'Laptop', target: 100_000, start: 0, monthly: 50_000, sort: 0, targetDate: null, askPayday: true, paydayDone: null as string | null, balance: 0 };

  it('the budget month starts on the start day, also across a new year', () => {
    expect(periodStart('2026-12-25', 25)).toBe('2026-12-25');
    expect(periodStart('2026-12-24', 25)).toBe('2026-11-25');
    expect(periodStart('2027-01-03', 25)).toBe('2026-12-25');
    expect(periodStart('2027-01-03', 1)).toBe('2027-01-01');
  });

  it('from payday until answered, then not before the next one', () => {
    expect(paydayDue([g], '2026-12-27', 25)).toEqual([{ goalId: 1, name: 'Laptop', date: '2026-12-25', amount: 50_000 }]);
    expect(paydayDue([{ ...g, paydayDone: '2026-12-27' }], '2027-01-24', 25)).toEqual([]);
    expect(paydayDue([{ ...g, paydayDone: '2026-12-27' }], '2027-01-25', 25)).toHaveLength(1);
    expect(paydayDue([{ ...g, paydayDone: '2026-12-25' }], '2026-12-25', 25)).toEqual([]); // answered on payday itself
  });

  it('switched on in the middle of a month it waits; on payday itself it asks at once', () => {
    expect(paydayDoneOnSwitch('2026-12-27', 25)).toBe('2026-12-27');
    expect(paydayDoneOnSwitch('2026-12-25', 25)).toBeNull();
  });

  it('never more than what is missing; quiet when off, reached or without an amount', () => {
    expect(paydayDue([{ ...g, balance: 80_000 }], '2026-12-27', 25)[0].amount).toBe(20_000);
    expect(paydayDue([{ ...g, askPayday: false }, { ...g, balance: 100_000 }, { ...g, monthly: 0 }], '2026-12-27', 25)).toEqual([]);
  });
});

describe('answering', () => {
  it('saves a normal deposit from the picked account, once', async () => {
    const { a, state, goal, waiting } = await user('payday.save');
    const bank = (await a.post('/api/accounts').send({ name: 'Bank', kind: 'bank', balance: 200_000 }).expect(201)).body.id;
    const id = await goal({});
    await waiting(id);
    expect((await state()).paydayDue).toMatchObject([{ goalId: id, amount: 50_000 }]);
    const e = (await a.post(`/api/goals/${id}/payday/save`).send({ amount: 50_000, accountId: bank }).expect(201)).body;
    expect(e).toMatchObject({ goalId: id, deposit: true, amount: 50_000, date: TODAY, accountId: bank });
    expect((await a.post(`/api/goals/${id}/payday/save`).send({ amount: 50_000 }).expect(409)).body.code).toBe('not_due');
    const s = await state();
    expect(s.paydayDue).toEqual([]);
    expect(s.goals[0].balance).toBe(50_000);
    expect(s.goalEntries).toHaveLength(1);
  });

  it('"Not this month" saves nothing and stops asking', async () => {
    const { a, state, goal, waiting } = await user('payday.skip');
    const id = await goal({});
    await waiting(id);
    await a.post(`/api/goals/${id}/payday/skip`).expect(200);
    await a.post(`/api/goals/${id}/payday/skip`).expect(409);
    const s = await state();
    expect(s.paydayDue).toEqual([]);
    expect(s.goalEntries).toEqual([]);
  });

  it("another account cannot answer for it or use someone else's money account", async () => {
    const mine = await user('payday.mine');
    const other = await user('payday.other');
    const id = await mine.goal({});
    await mine.waiting(id);
    await other.a.post(`/api/goals/${id}/payday/save`).send({ amount: 50_000 }).expect(404);
    await other.a.post(`/api/goals/${id}/payday/skip`).expect(404);
    const theirs = (await other.a.post('/api/accounts').send({ name: 'Cash', kind: 'cash', balance: 0 }).expect(201)).body.id;
    await mine.a.post(`/api/goals/${id}/payday/save`).send({ amount: 50_000, accountId: theirs }).expect(400);
    expect((await mine.state()).paydayDue).toHaveLength(1); // the refused try did not count as an answer
  });
});

describe('the switch', () => {
  it('an older app that does not send it leaves it alone; editing a goal does not ask again', async () => {
    const { a, state, goal, waiting } = await user('payday.edit');
    const id = await goal({});
    await waiting(id);
    await a.post(`/api/goals/${id}/payday/skip`).expect(200);
    await a.put(`/api/goals/${id}`).send({ name: 'New laptop', target: 100_000, monthly: 50_000 }).expect(200);
    await a.put(`/api/goals/${id}`).send({ name: 'New laptop', target: 100_000, monthly: 40_000, askPayday: true }).expect(200);
    let s = await state();
    expect(s.goals[0]).toMatchObject({ askPayday: true, monthly: 40_000 });
    expect(s.paydayDue).toEqual([]);
    await a.put(`/api/goals/${id}`).send({ name: 'New laptop', target: 100_000, monthly: 40_000, askPayday: false }).expect(200);
    s = await state();
    expect(s.goals[0].askPayday).toBe(false);
  });

  it('comes back with Undo and with a restored backup', async () => {
    const { a, state, goal, waiting } = await user('payday.back');
    const id = await goal({});
    await waiting(id);
    const undo = (await a.delete(`/api/goals/${id}`).expect(200)).body.undo;
    await a.post(`/api/undo/${undo}`).expect(200);
    expect((await state()).paydayDue).toHaveLength(1);
    const backup = (await a.get('/api/backup').expect(200)).body;
    await a.post(`/api/goals/${id}/payday/skip`).expect(200);
    await a.post('/api/backup/restore').send({ password: 'long-enough-pass', backup }).expect(200);
    expect((await state()).paydayDue).toMatchObject([{ name: 'Laptop', amount: 50_000 }]);
    // A file from before 6.1.2 has no switch: the goal comes back with it off
    for (const g of backup.tables.goals) { delete g.ask_payday; delete g.payday_done; }
    await a.post('/api/backup/restore').send({ password: 'long-enough-pass', backup }).expect(200);
    expect((await state()).goals[0].askPayday).toBe(false);
  });
});
