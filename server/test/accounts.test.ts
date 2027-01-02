/** 4.0.0 accounts: balances from today, every movement's sign, transfers, fixes, ownership and backups. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { budgetMonthOf } from '../src/accounts.js';
import { createApp } from '../src/app.js';
import { createPgliteDb, type Db } from '../src/db.js';
import { addDays } from '../src/dates.js';
import { migrate } from '../src/migrate.js';

const here = path.dirname(fileURLToPath(import.meta.url));
let db: Db;
let app: ReturnType<typeof createApp>;

// The server's date is "today" (X-Local-Date may only move it by a day), so the test follows the calendar.
const today = new Date().toISOString().slice(0, 10);
const month = today.slice(0, 7);
const yesterday = addDays(today, -1);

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
  const cat = (await a.post('/api/categories').send({ name: 'Food', month }).expect(201)).body.id as number;
  return { a, cat };
}
const balances = async (a: request.Agent) => (await a.get('/api/accounts').expect(200)).body as { accounts: { id: number; name: string; balance: number; archived: boolean }[]; total: number };
const balanceOf = async (a: request.Agent, id: number) => (await balances(a)).accounts.find((x) => x.id === id)!.balance;

describe('budgetMonthOf', () => {
  it('finds the budget month a date falls in', () => {
    expect(budgetMonthOf('2026-12-05', 1)).toBe('2026-12');
    expect(budgetMonthOf('2026-12-05', 25)).toBe('2026-11');
    expect(budgetMonthOf('2027-01-10', 25)).toBe('2026-12');
    expect(budgetMonthOf('2026-12-25', 25)).toBe('2026-12');
  });
});

describe('accounts', () => {
  it('start from the balance typed today; each movement moves it the right way; older entries never count', async () => {
    const { a, cat } = await user('acc.signs');
    const bank = (await a.post('/api/accounts').send({ name: 'Banque Misr', kind: 'bank', balance: 1_000_000 }).expect(201)).body;
    expect(bank).toMatchObject({ name: 'Banque Misr', kind: 'bank', balance: 1_000_000, startDate: today, archived: false });

    await a.post('/api/expenses?force=1').send({ date: today, categoryId: cat, amount: 25_000, accountId: bank.id }).expect(201);
    await a.post('/api/expenses?force=1').send({ date: yesterday, categoryId: cat, amount: 99_000, accountId: bank.id }).expect(201); // before the account: ignored
    await a.post('/api/expenses?force=1').send({ date: today, categoryId: cat, amount: 7_000 }).expect(201); // 5.7.1: names none, so the first account pays
    await a.post('/api/incomes?force=1').send({ date: today, amount: 50_000, accountId: bank.id }).expect(201);
    const goal = (await a.post('/api/goals').send({ name: 'Trip', target: 500_000 }).expect(201)).body.id;
    await a.post(`/api/goals/${goal}/entries?force=1`).send({ date: today, deposit: true, amount: 100_000, accountId: bank.id }).expect(201);
    await a.post(`/api/goals/${goal}/entries?force=1`).send({ date: today, deposit: false, amount: 30_000, accountId: bank.id }).expect(201);
    await a.post('/api/loans?force=1').send({ date: today, person: 'Omar', borrowed: true, repayment: false, amount: 200_000, accountId: bank.id }).expect(201);
    await a.post('/api/loans?force=1').send({ date: today, person: 'Omar', borrowed: true, repayment: true, amount: 50_000, accountId: bank.id }).expect(201);
    await a.post('/api/loans?force=1').send({ date: today, person: 'Sara', borrowed: false, repayment: false, amount: 40_000, accountId: bank.id }).expect(201);
    await a.post('/api/loans?force=1').send({ date: today, person: 'Sara', borrowed: false, repayment: true, amount: 10_000, accountId: bank.id }).expect(201);
    // 1,000,000 âˆ’ 25,000 + 50,000 âˆ’ 100,000 + 30,000 + 200,000 âˆ’ 50,000 âˆ’ 40,000 + 10,000
    expect(await balanceOf(a, bank.id)).toBe(1_068_000);

    // The expense carries its account, and an edit that leaves the account out keeps it.
    const st = (await a.get(`/api/state?month=${month}`).expect(200)).body;
    const e = st.expenses.find((x: { amount: number }) => x.amount === 25_000);
    expect(e.accountId).toBe(bank.id);
    expect(st.accounts.map((x: { id: number }) => x.id)).toEqual([bank.id]);
    await a.put(`/api/expenses/${e.id}?force=1`).send({ date: today, categoryId: cat, amount: 20_000 }).expect(200);
    expect(await balanceOf(a, bank.id)).toBe(1_073_000);
    await a.put(`/api/expenses/${e.id}?force=1`).send({ date: today, categoryId: cat, amount: 20_000, accountId: null }).expect(200);
    expect(await balanceOf(a, bank.id)).toBe(1_093_000);
  });

  it('5.7.1: the setup makes all accounts at once and only once; every new entry and the next income use an account', async () => {
    const { a, cat } = await user('acc.setup');
    const mine = [
      { name: 'Cash', kind: 'cash', balance: 30_000 },
      { name: 'Bank', kind: 'bank', balance: 0 },
    ];
    await a.post('/api/accounts/setup').send({ accounts: [] }).expect(400);
    await a.post('/api/accounts/setup').send({ accounts: [mine[0], { name: '', kind: 'bank', balance: 0 }] }).expect(400);
    expect((await balances(a)).accounts).toEqual([]);
    const made = (await a.post('/api/accounts/setup').send({ accounts: mine }).expect(201)).body.accounts as { id: number; name: string }[];
    expect(made.map((x) => x.name)).toEqual(['Cash', 'Bank']);
    const again = (await a.post('/api/accounts/setup').send({ accounts: mine }).expect(201)).body.accounts as { id: number }[];
    expect(again.map((x) => x.id)).toEqual(made.map((x) => x.id));

    // An older app says "no account": the first one pays, for every kind of entry.
    await a.post('/api/expenses?force=1').send({ date: today, categoryId: cat, amount: 1_000, accountId: null }).expect(201);
    await a.post('/api/incomes?force=1').send({ date: today, amount: 500 }).expect(201);
    await a.post('/api/loans?force=1').send({ date: today, person: 'Omar', borrowed: true, repayment: false, amount: 300 }).expect(201);
    await a.post('/api/recurring').send({ categoryId: cat, amount: 200, description: 'Rent', day: Number(today.slice(8)), autoAdd: true, paused: false }).expect(201);
    await a.get(`/api/state?month=${month}`).expect(200);
    expect(await balanceOf(a, made[0].id)).toBe(30_000 - 1_000 + 500 + 300 - 200);

    // The month already running is left alone; the next one pays its income into the bank account.
    const next = month.endsWith('-12') ? `${Number(month.slice(0, 4)) + 1}-01` : `${month.slice(0, 5)}${String(Number(month.slice(5)) + 1).padStart(2, '0')}`;
    expect((await a.get(`/api/state?month=${month}`).expect(200)).body.budget.incomeAccountId).toBeNull();
    expect((await a.get(`/api/state?month=${next}`).expect(200)).body.budget.incomeAccountId).toBe(made[1].id);
  });

  it('a split takes the whole bill from the account; transfers move money; Fix balance corrects it', async () => {
    const { a, cat } = await user('acc.moves');
    const bank = (await a.post('/api/accounts').send({ name: 'Bank', kind: 'bank', balance: 100_000 }).expect(201)).body;
    const cash = (await a.post('/api/accounts').send({ name: 'Cash', kind: 'cash', balance: 5_000 }).expect(201)).body;
    await a.post('/api/expenses?force=1').send({ date: today, categoryId: cat, amount: 3_000, split: { person: 'Mona', share: 2_000 }, accountId: bank.id }).expect(201);
    expect(await balanceOf(a, bank.id)).toBe(95_000); // my 3,000 + Mona's 2,000

    await a.post('/api/account-transfers').send({ from: bank.id, to: cash.id, amount: 20_000, date: today }).expect(201);
    let b = await balances(a);
    expect(b.accounts.map((x) => x.balance)).toEqual([75_000, 25_000]);
    expect(b.total).toBe(100_000);
    await a.post('/api/account-transfers').send({ from: bank.id, to: bank.id, amount: 1, date: today }).expect(400);

    const fixed = (await a.post(`/api/accounts/${cash.id}/fix`).send({ actual: 24_500 }).expect(200)).body;
    expect(fixed.balance).toBe(24_500);
    const moves = (await a.get(`/api/accounts/${cash.id}/moves`).expect(200)).body.moves as { kind: string; amount: number }[];
    expect(moves.map((m) => [m.kind, m.amount]).sort()).toEqual([['fix', -500], ['transfer-in', 20_000]].sort());
    // The same number again changes nothing.
    await a.post(`/api/accounts/${cash.id}/fix`).send({ actual: 24_500 }).expect(200);
    expect((await a.get(`/api/accounts/${cash.id}/moves`).expect(200)).body.moves).toHaveLength(2);
  });

  it("the month's income lands on the first day of the budget month, once that day is after the account's start", async () => {
    const { a } = await user('acc.income');
    const bank = (await a.post('/api/accounts').send({ name: 'Bank', balance: 0 }).expect(201)).body;
    await a.put(`/api/budget/${month}`).send({ income: 800_000, uniDays: 0, uniWeeks: 4, uniCost: 0, savePlan: 0, loanPlan: 0, incomeAccountId: bank.id }).expect(200);
    const st = (await a.get(`/api/state?month=${month}`).expect(200)).body;
    expect(st.budget.incomeAccountId).toBe(bank.id);
    const moves = async () => (await a.get(`/api/accounts/${bank.id}/moves`).expect(200)).body.moves as { kind: string }[];
    // What was typed already holds this month's pay, also when the account is added on the 1st itself (6.2.0).
    expect(await balanceOf(a, bank.id)).toBe(0);
    await db.query('UPDATE accounts SET start_date = $1 WHERE id = $2', [`${month}-01`, bank.id]);
    expect(await balanceOf(a, bank.id)).toBe(0);
    expect(await moves()).toEqual([]);
    // Pretend it was added the day before: this month's pay now counts.
    await db.query("UPDATE accounts SET start_date = $1::date - 1 WHERE id = $2", [`${month}-01`, bank.id]);
    expect(await balanceOf(a, bank.id)).toBe(800_000);
    expect((await moves()).map((m) => m.kind)).toEqual(['monthly-income']);
    // An older app that saves the budget without incomeAccountId keeps it.
    await a.put(`/api/budget/${month}`).send({ income: 900_000, uniDays: 0, uniWeeks: 4, uniCost: 0, savePlan: 0, loanPlan: 0 }).expect(200);
    expect(await balanceOf(a, bank.id)).toBe(900_000);
  });

  it("refuses another user's account everywhere, and keeps each user's accounts apart", async () => {
    const one = await user('acc.one');
    const two = await user('acc.two');
    const mine = (await one.a.post('/api/accounts').send({ name: 'Mine', balance: 10 }).expect(201)).body;
    await two.a.post('/api/expenses?force=1').send({ date: today, categoryId: two.cat, amount: 5, accountId: mine.id }).expect(400);
    await two.a.post('/api/incomes?force=1').send({ date: today, amount: 5, accountId: mine.id }).expect(400);
    await two.a.post('/api/account-transfers').send({ from: mine.id, to: mine.id + 1, amount: 5, date: today }).expect(400);
    await two.a.post(`/api/accounts/${mine.id}/fix`).send({ actual: 0 }).expect(404);
    await two.a.put(`/api/accounts/${mine.id}`).send({ name: 'Taken' }).expect(404);
    await two.a.delete(`/api/accounts/${mine.id}`).expect(404);
    await two.a.get(`/api/accounts/${mine.id}/moves`).expect(404);
    expect((await balances(two.a)).accounts).toEqual([]);
    expect((await balances(one.a)).accounts[0]).toMatchObject({ name: 'Mine', balance: 10 });
  });

  it('an account with history can only be archived; an empty one can be deleted', async () => {
    const { a, cat } = await user('acc.archive');
    const used = (await a.post('/api/accounts').send({ name: 'Used', balance: 100 }).expect(201)).body;
    const empty = (await a.post('/api/accounts').send({ name: 'Empty' }).expect(201)).body;
    await a.post('/api/expenses?force=1').send({ date: today, categoryId: cat, amount: 10, accountId: used.id }).expect(201);
    expect((await a.delete(`/api/accounts/${used.id}`).expect(409)).body.code).toBe('in_use');
    await a.put(`/api/accounts/${used.id}`).send({ archived: true }).expect(200);
    const b = await balances(a);
    expect(b.accounts.find((x) => x.id === used.id)?.archived).toBe(true);
    expect(b.total).toBe(0); // archived accounts are left out of the total
    expect((await a.get(`/api/state?month=${month}`).expect(200)).body.accounts.map((x: { id: number }) => x.id)).toEqual([empty.id]);
    await a.delete(`/api/accounts/${empty.id}`).expect(204);
  });

  it('repeating and planned expenses keep their account', async () => {
    const { a, cat } = await user('acc.auto');
    const bank = (await a.post('/api/accounts').send({ name: 'Bank', balance: 50_000 }).expect(201)).body;
    await a.post('/api/recurring').send({ categoryId: cat, amount: 10_000, description: 'Rent', day: Number(today.slice(8)), autoAdd: true, paused: false, accountId: bank.id }).expect(201);
    await a.get(`/api/state?month=${month}`).expect(200); // adds it automatically
    expect(await balanceOf(a, bank.id)).toBe(40_000);
    const rules = (await a.get('/api/recurring').expect(200)).body.rules;
    expect(rules[0].accountId).toBe(bank.id);

    const tomorrow = addDays(today, 1);
    const p = (await a.post('/api/planned').send({ date: tomorrow, categoryId: cat, amount: 5_000, accountId: bank.id }).expect(201)).body;
    expect(p.accountId).toBe(bank.id);
    const e = (await a.post(`/api/planned/${p.id}/add`).set('X-Local-Date', tomorrow).send({ amount: 6_000 }).expect(201)).body;
    expect(e.accountId).toBe(bank.id);
  });

  it('a backup keeps accounts and which entries used them; an older backup without accounts still restores', async () => {
    const { a, cat } = await user('acc.backup');
    const bank = (await a.post('/api/accounts').send({ name: 'Bank', kind: 'bank', balance: 70_000 }).expect(201)).body;
    const cash = (await a.post('/api/accounts').send({ name: 'Cash', kind: 'cash', balance: 0 }).expect(201)).body;
    await a.post('/api/expenses?force=1').send({ date: today, categoryId: cat, amount: 1_000, accountId: bank.id }).expect(201);
    await a.post('/api/account-transfers').send({ from: bank.id, to: cash.id, amount: 9_000, date: today }).expect(201);
    await a.post(`/api/accounts/${cash.id}/fix`).send({ actual: 8_000 }).expect(200);
    const before = (await balances(a)).accounts.map((x) => [x.name, x.balance]);
    const backup = (await a.get('/api/backup').expect(200)).body;
    expect(backup.tables.accounts).toHaveLength(2);

    await a.post('/api/backup/restore').send({ password: 'long-enough-pass', backup }).expect(200);
    expect((await balances(a)).accounts.map((x) => [x.name, x.balance])).toEqual(before);

    const old = { ...backup, tables: { ...backup.tables } };
    delete old.tables.accounts;
    delete old.tables.account_transfers;
    delete old.tables.account_adjustments;
    await a.post('/api/backup/restore').send({ password: 'long-enough-pass', backup: old }).expect(200);
    expect((await balances(a)).accounts).toEqual([]);
  });

  it('caps the number of accounts', async () => {
    const { a } = await user('acc.limit');
    for (let i = 0; i < 20; i++) await a.post('/api/accounts').send({ name: `A${i}` }).expect(201);
    expect((await a.post('/api/accounts').send({ name: 'One more' }).expect(409)).body.code).toBe('limit');
  });
});
