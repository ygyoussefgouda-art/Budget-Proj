/** 3.0.0 Smart forecast: GET /api/forecast gathers the account's own numbers (docs/PLAN-3.0.md, Part 1). */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createPgliteDb, type Db } from '../src/db.js';
import { addDays } from '../src/dates.js';
import { budgetMonth } from '../src/forecast.js';
import { migrate } from '../src/migrate.js';

const here = path.dirname(fileURLToPath(import.meta.url));
let db: Db;
let app: ReturnType<typeof createApp>;

// The server's own date is "today" (X-Local-Date may only move it by a day), so the test follows the calendar.
const today = new Date().toISOString().slice(0, 10);
const month = today.slice(0, 7);
const prevMonth = (() => {
  const [y, m] = month.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
})();
const { from, last } = budgetMonth(month, 1);

beforeAll(async () => {
  db = await createPgliteDb();
  await migrate(db, path.join(here, '..', 'migrations'));
  app = createApp(db, { requireEmail: false, strongPasswords: false, csrfHeader: false, starterCategories: false });
}, 60_000);
afterAll(async () => {
  await db?.close();
});

async function account(username: string) {
  const a = request.agent(app);
  await a.post('/api/auth/signup').send({ username, password: 'long-enough-pass' }).expect(201);
  const cat = (await a.post('/api/categories').send({ name: 'Food', month: prevMonth }).expect(201)).body.id as number;
  return { a, cat };
}

describe('budgetMonth', () => {
  it('runs from the start day to the day before it next month, across a year end', () => {
    expect(budgetMonth('2026-11', 1)).toEqual({ from: '2026-11-01', last: '2026-11-30' });
    expect(budgetMonth('2026-12', 25)).toEqual({ from: '2026-12-25', last: '2027-01-24' });
  });
});

describe('GET /api/forecast', () => {
  it('returns this month per day and per category, history from the first expense, and bills still to come', async () => {
    const { a, cat } = await account('forecast.user');
    await a.post('/api/expenses?force=1').send({ date: today, categoryId: cat, amount: 4000 }).expect(201);
    await a.post('/api/expenses?force=1').send({ date: today, categoryId: cat, amount: 1000 }).expect(201);
    await a.post('/api/expenses?force=1').send({ date: `${prevMonth}-15`, categoryId: cat, amount: 9000 }).expect(201);
    // A bill later this month (only if there is a later day), and one added automatically today (left out of the pace)
    const laterDay = Number(last.slice(8)) > Number(today.slice(8)) ? Number(last.slice(8)) : null;
    if (laterDay) await a.post('/api/recurring').send({ categoryId: cat, amount: 30000, description: 'Internet', day: laterDay, autoAdd: false, paused: false }).expect(201);
    await a.post('/api/recurring').send({ categoryId: cat, amount: 50000, description: 'Rent', day: Number(today.slice(8)), autoAdd: true, paused: false }).expect(201);
    await a.get(`/api/state?month=${month}`).expect(200); // runs the automatic add

    const f = (await a.get(`/api/forecast?month=${month}`).expect(200)).body;
    expect(f).toMatchObject({ current: true, from, last, today });
    // Today's ordinary spending only: the automatically added rent is a bill, not pace
    expect(f.days).toEqual([{ date: today, total: 5000 }]);
    expect(f.categories).toEqual([{ categoryId: cat, total: 5000 }]);
    expect(f.history.from).toBe(`${prevMonth}-15`); // history starts at the first expense, not 3 empty months back
    expect(f.history.to).toBe(addDays(from, -1));
    expect(f.history.days).toEqual([{ date: `${prevMonth}-15`, total: 9000 }]);
    if (laterDay) expect(f.bills).toEqual([{ date: last, amount: 30000, categoryId: cat, description: 'Internet' }]);
    else expect(f.bills).toEqual([]);
    expect(f.bills.some((b: { description: string }) => b.description === 'Rent')).toBe(false);
  });

  it('says a month that is not the current one is not current, with nothing in it', async () => {
    const { a } = await account('forecast.past');
    const f = (await a.get(`/api/forecast?month=${prevMonth}`).expect(200)).body;
    expect(f.current).toBe(false);
    expect(f.days).toEqual([]);
    expect(f.bills).toEqual([]);
  });

  it('Patterns: finds repeating payments that are not recurring yet, and compares weekends with weekdays', async () => {
    const { a, cat } = await account('patterns.user');
    // The same "Gym" payment in 3 different calendar months, amounts within 10%
    const monthAgo = (n: number) => {
      const d = new Date(`${today}T00:00:00Z`);
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() - n);
      return d.toISOString().slice(0, 7);
    };
    for (const [n, amount] of [[1, 30000], [2, 31000], [3, 30000]] as const) {
      await a.post('/api/expenses?force=1').send({ date: `${monthAgo(n)}-05`, categoryId: cat, amount, description: 'Gym' }).expect(201);
    }
    // Twice only: not a pattern; and a varying amount: not a pattern
    await a.post('/api/expenses?force=1').send({ date: `${monthAgo(1)}-08`, categoryId: cat, amount: 5000, description: 'Cinema' }).expect(201);
    await a.post('/api/expenses?force=1').send({ date: `${monthAgo(2)}-08`, categoryId: cat, amount: 5000, description: 'Cinema' }).expect(201);
    for (const [n, amount] of [[1, 10000], [2, 40000], [3, 10000]] as const) {
      await a.post('/api/expenses?force=1').send({ date: `${monthAgo(n)}-10`, categoryId: cat, amount, description: 'Groceries' }).expect(201);
    }

    let p = (await a.get('/api/patterns').expect(200)).body;
    expect(p.repeating).toEqual([{ categoryId: cat, description: 'Gym', amount: 30000, day: 5, months: 3 }]);
    expect(p.weekend.days).toBeGreaterThan(28);
    expect(typeof p.weekend.weekendPerDay).toBe('number');
    expect(p.month === null || typeof p.month.usualSoFar === 'number').toBe(true);

    // Once it's a recurring rule, it is no longer suggested
    await a.post('/api/recurring').send({ categoryId: cat, amount: 30000, description: 'gym', day: 5, autoAdd: false, paused: false }).expect(201);
    p = (await a.get('/api/patterns').expect(200)).body;
    expect(p.repeating).toEqual([]);

    // A brand-new account has nothing to say
    const { a: fresh } = await account('patterns.fresh');
    expect((await fresh.get('/api/patterns').expect(200)).body).toEqual({ weekend: null, repeating: [], month: null });
  });

  it("never shows another account's spending, and needs a session and a valid month", async () => {
    const { a: first, cat } = await account('forecast.one');
    await first.post('/api/expenses?force=1').send({ date: today, categoryId: cat, amount: 7000 }).expect(201);
    const { a: second } = await account('forecast.two');
    const f = (await second.get(`/api/forecast?month=${month}`).expect(200)).body;
    expect(f.days).toEqual([]);
    expect(f.history.from).toBeNull();
    await request(app).get(`/api/forecast?month=${month}`).expect(401);
    expect((await second.get('/api/forecast?month=2026-13')).status).toBe(400);
  });
});
