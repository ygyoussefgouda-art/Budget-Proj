/** 4.2.2 statement import and the category memory: preview, idempotent import, undo, learning, ownership. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createPgliteDb, type Db } from '../src/db.js';
import { addDays } from '../src/dates.js';
import { merchantPattern } from '../src/imports.js';
import { migrate } from '../src/migrate.js';

const here = path.dirname(fileURLToPath(import.meta.url));
let db: Db;
let app: ReturnType<typeof createApp>;
const today = new Date().toISOString().slice(0, 10);
const month = today.slice(0, 7);
const d1 = addDays(today, -3);
const d2 = addDays(today, -2);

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
  const fun = (await a.post('/api/categories').send({ name: 'Going out', month }).expect(201)).body.id as number;
  const bank = (await a.post('/api/accounts').send({ name: 'Bank', kind: 'bank', startBalance: 100000 }).expect(201)).body.id as number;
  return { a, food, fun, bank };
}

const rows = (food: number) => [
  { date: d1, amount: 25000, kind: 'expense', description: 'POS CARREFOUR MAADI 4411', importKey: 'k-carrefour-1', categoryId: food },
  { date: d2, amount: 6000, kind: 'expense', description: 'UBER TRIP 8812', importKey: 'k-uber-1', categoryId: food },
  { date: d2, amount: 500000, kind: 'income', description: 'SALARY', importKey: 'k-salary-1' },
];

describe('merchantPattern', () => {
  it('drops numbers and punctuation, keeps the shop', () => {
    expect(merchantPattern('POS  CARREFOUR-MAADI #4411')).toBe('pos carrefour maadi');
    expect(merchantPattern('١٢٣ كارفور')).toBe('كارفور');
    expect(merchantPattern('12345')).toBe('');
  });
});

describe('statement import', () => {
  it('previews, imports once, skips the same rows again, and undoes the whole import', async () => {
    const { a, food, bank } = await user('imp1');
    // Something logged by hand with the same date and amount as the Uber row.
    await a.post('/api/expenses').send({ date: d2, categoryId: food, amount: 6000, description: 'taxi' }).expect(201);

    const pre = (await a.post('/api/imports/preview').send({ rows: rows(food).map(({ categoryId: _c, ...x }) => x) }).expect(200)).body.rows;
    expect(pre.map((x: { status: string }) => x.status)).toEqual(['new', 'maybe', 'new']);

    const out = (await a.post('/api/imports').send({ accountId: bank, source: 'Bank statement', rows: rows(food) }).expect(201)).body;
    expect(out).toMatchObject({ added: 3, skipped: 0 });
    expect(out.batchId).toBeGreaterThan(0);

    const again = (await a.post('/api/imports/preview').send({ rows: rows(food).map(({ categoryId: _c, ...x }) => x) }).expect(200)).body.rows;
    expect(again.map((x: { status: string }) => x.status)).toEqual(['imported', 'imported', 'imported']);
    const twice = (await a.post('/api/imports').send({ accountId: bank, rows: rows(food) }).expect(200)).body;
    expect(twice).toEqual({ batchId: null, added: 0, skipped: 3 });

    const list = (await a.get('/api/imports').expect(200)).body.imports;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: out.batchId, source: 'Bank statement', accountId: bank, expenses: 2, incomes: 1 });

    // The rows are linked to the account they came from.
    expect((await db.query('SELECT COUNT(*)::int AS n FROM expenses WHERE account_id = $1 AND import_key IS NOT NULL', [bank])).rows[0].n).toBe(2);

    expect((await a.delete(`/api/imports/${out.batchId}`).expect(200)).body).toEqual({ removed: 3 });
    // Only the expense logged by hand is still there.
    const left = (await db.query("SELECT description FROM expenses e JOIN users u ON u.id = e.user_id WHERE u.username = 'imp1'")).rows;
    expect(left.map((x) => x.description)).toEqual(['taxi']);
    expect((await db.query("SELECT COUNT(*)::int AS n FROM incomes i JOIN users u ON u.id = i.user_id WHERE u.username = 'imp1'")).rows[0].n).toBe(0);
    expect((await a.get('/api/imports').expect(200)).body.imports).toHaveLength(0);
  });

  it('learns categories from imports and from saved found payments', async () => {
    const { a, food, fun } = await user('imp2');
    await a.post('/api/imports').send({ rows: [{ date: d1, amount: 100, kind: 'expense', description: 'POS CARREFOUR MAADI 1', importKey: 'k-learn-1', categoryId: food }] }).expect(201);
    // A saved found payment teaches "vox cinemas" -> Going out.
    await a.post('/api/expenses').send({ date: d1, categoryId: fun, amount: 9000, description: 'VOX CINEMAS 22', learn: true }).expect(201);
    const cats = (await a.post('/api/categorize').send({ items: ['POS CARREFOUR MAADI 778', 'vox cinemas', 'Purchase at VOX CINEMAS CFC', 'Unknown shop', ''] }).expect(200)).body.categories;
    expect(cats).toEqual([food, fun, fun, null, null]);
    // Without "learn", a plain expense still helps through history (same text).
    await a.post('/api/expenses').send({ date: d1, categoryId: fun, amount: 500, description: 'Koshary Tahrir' }).expect(201);
    expect((await a.post('/api/categorize').send({ items: ['koshary tahrir'] }).expect(200)).body.categories).toEqual([fun]);
  });

  it('checks categories, accounts and other users', async () => {
    const one = await user('imp3');
    const two = await user('imp4');
    // Expense rows need a category, and it must be mine.
    await one.a.post('/api/imports').send({ rows: [{ date: d1, amount: 100, kind: 'expense', description: 'x', importKey: 'k-nocat-1' }] }).expect(400);
    await one.a.post('/api/imports').send({ rows: [{ date: d1, amount: 100, kind: 'expense', description: 'x', importKey: 'k-cat-1', categoryId: two.food }] }).expect(400);
    // Another user's account.
    await one.a.post('/api/imports').send({ accountId: two.bank, rows: [{ date: d1, amount: 100, kind: 'income', importKey: 'k-acc-1' }] }).expect(400);
    // The same import key in another account is a different row.
    await one.a.post('/api/imports').send({ rows: [{ date: d1, amount: 100, kind: 'income', importKey: 'k-shared-1' }] }).expect(201);
    await two.a.post('/api/imports').send({ rows: [{ date: d1, amount: 100, kind: 'income', importKey: 'k-shared-1' }] }).expect(201);
    // Undoing someone else's import is not found; rules don't leak.
    const theirs = (await two.a.get('/api/imports').expect(200)).body.imports[0].id;
    await one.a.delete(`/api/imports/${theirs}`).expect(404);
    await two.a.post('/api/expenses').send({ date: d1, categoryId: two.fun, amount: 900, description: 'Secret Shop', learn: true }).expect(201);
    expect((await one.a.post('/api/categorize').send({ items: ['secret shop'] }).expect(200)).body.categories).toEqual([null]);
    // Bad rows are refused.
    await one.a.post('/api/imports').send({ rows: [] }).expect(400);
    await one.a.post('/api/imports').send({ rows: [{ date: d1, amount: 100, kind: 'income', importKey: 'bad key!' }] }).expect(400);
  });

  it('keeps learned rules in backups and clears them on reset', async () => {
    const { a, fun } = await user('imp5');
    await a.post('/api/expenses').send({ date: d1, categoryId: fun, amount: 9000, description: 'VOX CINEMAS', learn: true }).expect(201);
    const backup = (await a.get('/api/backup').expect(200)).body;
    expect(backup.tables.merchant_rules).toEqual([{ pattern: 'vox cinemas', category_id: fun, hits: 1 }]);
    await a.post('/api/backup/restore').send({ password: 'long-enough-pass', backup }).expect(200);
    const newFun = (await a.get(`/api/state?month=${month}`).expect(200)).body.categories.find((c: { name: string }) => c.name === 'Going out').id;
    expect((await a.post('/api/categorize').send({ items: ['VOX CINEMAS mall'] }).expect(200)).body.categories).toEqual([newFun]);
    await a.post('/api/reset').send({ password: 'long-enough-pass' }).expect(200);
    expect((await db.query("SELECT COUNT(*)::int AS n FROM merchant_rules m JOIN users u ON u.id = m.user_id WHERE u.username = 'imp5'")).rows[0].n).toBe(0);
  });
});
