/** 4.0.0 Year in review: GET /api/reports/year-review gathers a whole year in one request. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createPgliteDb, type Db } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { yearRange } from '../src/yearReview.js';

const here = path.dirname(fileURLToPath(import.meta.url));
let db: Db;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  db = await createPgliteDb();
  await migrate(db, path.join(here, '..', 'migrations'));
  app = createApp(db, { requireEmail: false, strongPasswords: false, csrfHeader: false, starterCategories: false });
}, 60_000);
afterAll(async () => {
  await db?.close();
});

describe('yearRange', () => {
  it('covers the twelve budget months of the year', () => {
    expect(yearRange(2025, 1)).toEqual({ from: '2025-01-01', last: '2025-12-31' });
    expect(yearRange(2025, 25)).toEqual({ from: '2025-01-25', last: '2026-01-24' });
  });
});

describe('GET /api/reports/year-review', () => {
  it('returns totals, top categories, the biggest expense, the busiest weekday and goals reached that year', async () => {
    const a = request.agent(app);
    await a.post('/api/auth/signup').send({ username: 'year.review', password: 'long-enough-pass' }).expect(201);
    const food = (await a.post('/api/categories').send({ name: 'Food', month: '2025-01' }).expect(201)).body.id;
    const rent = (await a.post('/api/categories').send({ name: 'Rent', month: '2025-01' }).expect(201)).body.id;
    for (const m of ['2025-03', '2025-04']) {
      await a.put(`/api/budget/${m}`).send({ income: 1_000_000, uniDays: 0, uniWeeks: 4, uniCost: 0, savePlan: 0, loanPlan: 0 }).expect(200);
    }
    const add = (date: string, categoryId: number, amount: number, description = '') =>
      a.post('/api/expenses?force=1').send({ date, categoryId, amount, description }).expect(201);
    await add('2025-03-03', rent, 400_000, 'March rent'); // a Monday
    await add('2025-03-10', food, 20_000); // a Monday
    await add('2025-04-05', food, 30_000); // a Saturday
    await add('2024-12-31', food, 999_999); // last year: left out
    await add('2026-01-01', food, 999_999); // next year: left out
    await a.post('/api/incomes?force=1').send({ date: '2025-04-20', amount: 50_000 }).expect(201);

    const reached = (await a.post('/api/goals').send({ name: 'Laptop', target: 100_000 }).expect(201)).body.id;
    await a.post(`/api/goals/${reached}/entries?force=1`).send({ date: '2025-02-01', deposit: true, amount: 60_000 }).expect(201);
    await a.post(`/api/goals/${reached}/entries?force=1`).send({ date: '2025-06-01', deposit: true, amount: 50_000 }).expect(201);
    const notYet = (await a.post('/api/goals').send({ name: 'Car', target: 9_000_000 }).expect(201)).body.id;
    await a.post(`/api/goals/${notYet}/entries?force=1`).send({ date: '2025-05-01', deposit: true, amount: 10_000 }).expect(201);
    await a.post('/api/goals').send({ name: 'Started full', target: 10, start: 20 }).expect(201);

    const r = (await a.get('/api/reports/year-review?y=2025').expect(200)).body;
    expect(r).toMatchObject({ year: 2025, from: '2025-01-01', last: '2025-12-31', expenseCount: 3, trackedMonths: 2 });
    expect(r.months).toHaveLength(12);
    expect(r.totals).toEqual({ income: 2_050_000, spent: 450_000, saved: 120_000, repaid: 0 });
    expect(r.topCategories.map((c: { name: string; amount: number }) => [c.name, c.amount])).toEqual([
      ['Rent', 400_000],
      ['Food', 50_000],
    ]);
    expect(r.biggestExpense).toEqual({ description: 'March rent', category: 'Rent', amount: 400_000, date: '2025-03-03' });
    expect(r.busiestWeekday).toEqual({ dow: 1, total: 420_000 });
    expect(r.goalsReached).toEqual([{ id: reached, name: 'Laptop', target: 100_000, date: '2025-06-01' }]);

    // A year with nothing in it answers with empty parts, not an error.
    const empty = (await a.get('/api/reports/year-review?y=2023').expect(200)).body;
    expect(empty).toMatchObject({ expenseCount: 0, trackedMonths: 0, topCategories: [], biggestExpense: null, busiestWeekday: null, goalsReached: [] });
    await a.get('/api/reports/year-review?y=1999').expect(400);
  });
});
