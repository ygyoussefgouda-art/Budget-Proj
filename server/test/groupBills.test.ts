/** 3.2.0 Repeating shared bills in a group: ask first, monthly or weekly, who may change/skip, once per date. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { addDays, weeklyDates } from '../src/dates.js';
import { createPgliteDb, type Db } from '../src/db.js';
import { migrate } from '../src/migrate.js';

const here = path.dirname(fileURLToPath(import.meta.url));
let db: Db;
let app: ReturnType<typeof createApp>;
const today = new Date().toISOString().slice(0, 10);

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
  await a.post('/api/auth/signup').send({ username, password: 'long-enough-pass' }).expect(201);
  return a;
}
const weekdayOf = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

describe('weeklyDates', () => {
  it('lists the weekday from the start, at most 8 weeks back', () => {
    // 2026-11-30 is a Monday
    expect(weeklyDates(1, '2026-11-01', '2026-11-01', '2026-11-30')).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30']);
    expect(weeklyDates(0, '2026-11-25', '2026-11-25', '2026-11-30')).toEqual(['2026-11-29']);
    expect(weeklyDates(3, '2026-12-01', '2026-12-01', '2026-11-30')).toEqual([]);
    expect(weeklyDates(1, '2025-01-01', '2025-01-01', '2026-11-30')).toHaveLength(9);
  });
});

describe('repeating group bills', () => {
  it('ask first: due dates show Add / Skip, each date is handled once, only the right people change or skip', async () => {
    const ann = await account('ann.rb');
    const bob = await account('bob.rb');
    const carl = await account('carl.rb');
    const { id } = (await ann.post('/api/groups').send({ name: 'Flat 9' }).expect(201)).body;
    await ann.post(`/api/groups/${id}/members`).send({ username: 'bob.rb' }).expect(201);
    await bob.post(`/api/groups/${id}/accept`).expect(200);
    const g = (await ann.get(`/api/groups/${id}`).expect(200)).body;
    const a = g.members.find((m: { name: string }) => m.name === 'ann.rb').id;
    const b = g.members.find((m: { name: string }) => m.name === 'bob.rb').id;

    // Bad input
    const base = { amount: 60000, description: 'Cleaner', paidBy: a, members: [{ memberId: a }, { memberId: b }] };
    await ann.post(`/api/groups/${id}/bills`).send({ ...base, every: 'month', day: 0 }).expect(400);
    await ann.post(`/api/groups/${id}/bills`).send({ ...base, every: 'week', day: 7 }).expect(400);
    await ann.post(`/api/groups/${id}/bills`).send({ ...base, description: '', every: 'week', day: 1 }).expect(400);
    await ann.post(`/api/groups/${id}/bills`).send({ ...base, split: 'exact', members: [{ memberId: a, share: 1 }, { memberId: b, share: 1 }], every: 'week', day: 1 }).expect(400);
    // Outsiders see nothing
    await carl.get(`/api/groups/${id}/bills`).expect(404);
    await carl.post(`/api/groups/${id}/bills`).send({ ...base, every: 'week', day: 1 }).expect(404);

    // Weekly on today's weekday, started two weeks ago: three dates are due
    const start = addDays(today, -14);
    const { id: billId } = (await ann.post(`/api/groups/${id}/bills`).send({ ...base, every: 'week', day: weekdayOf(today), startDate: start }).expect(201)).body;
    let mine = (await ann.get(`/api/groups/${id}/bills`).expect(200)).body;
    expect(mine.bills).toEqual([expect.objectContaining({ id: billId, every: 'week', paused: false, canEdit: true, canRemove: true, nextDate: addDays(today, 7) })]);
    expect(mine.due.map((d: { date: string }) => d.date)).toEqual([start, addDays(today, -7), today]);
    let bobs = (await bob.get(`/api/groups/${id}/bills`).expect(200)).body;
    expect(bobs.bills[0]).toMatchObject({ canEdit: false, canRemove: false });
    expect(bobs.due[0]).toMatchObject({ canAdd: true, canSkip: false });
    // Nothing was added by itself (ask first)
    expect((await ann.get(`/api/groups/${id}`).expect(200)).body.expenses).toEqual([]);

    // Bob can't change or skip Ann's bill, but can add it (with a different amount)
    await bob.put(`/api/groups/${id}/bills/${billId}`).send({ ...base, every: 'week', day: weekdayOf(today) }).expect(403);
    await bob.post(`/api/groups/${id}/bills/${billId}/skip`).send({ date: today }).expect(403);
    await bob.delete(`/api/groups/${id}/bills/${billId}`).expect(403);
    const add = (date: string) => ({ amount: 65000, description: 'Cleaner', date, paidBy: a, members: [{ memberId: a }, { memberId: b }], bill: { id: billId, date } });
    await bob.post(`/api/groups/${id}/expenses`).send(add(today)).expect(201);
    await ann.post(`/api/groups/${id}/expenses`).send(add(today)).expect(409); // already added
    await ann.post(`/api/groups/${id}/expenses`).send(add(addDays(today, 7))).expect(400); // not due yet
    await ann.post(`/api/groups/${id}/expenses`).send(add(addDays(today, -1))).expect(400); // not on the schedule
    // The refused tries added nothing
    expect((await ann.get(`/api/groups/${id}`).expect(200)).body.expenses).toEqual([expect.objectContaining({ amount: 65000 })]);

    // Ann skips last week's; the oldest one is still due, and it's in her inbox (she pays it), not Bob's
    await ann.post(`/api/groups/${id}/bills/${billId}/skip`).send({ date: addDays(today, -7) }).expect(200);
    await ann.post(`/api/groups/${id}/bills/${billId}/skip`).send({ date: addDays(today, -7) }).expect(409);
    mine = (await ann.get(`/api/groups/${id}/bills`).expect(200)).body;
    expect(mine.due.map((d: { date: string }) => d.date)).toEqual([start]);
    const inbox = (await ann.get('/api/inbox').expect(200)).body.items;
    expect(inbox).toContainEqual(expect.objectContaining({ kind: 'bill_due', name: 'Cleaner', amount: 60000, id, group: 'Flat 9', key: `gb:${billId}:${start}` }));
    expect((await bob.get('/api/inbox').expect(200)).body.items.filter((x: { kind: string }) => x.kind === 'bill_due')).toEqual([]);

    // Paused: nothing due, nothing in the inbox
    await ann.put(`/api/groups/${id}/bills/${billId}`).send({ ...base, every: 'week', day: weekdayOf(today), paused: true }).expect(200);
    bobs = (await bob.get(`/api/groups/${id}/bills`).expect(200)).body;
    expect(bobs.due).toEqual([]);
    expect(bobs.bills[0]).toMatchObject({ paused: true, nextDate: null });
    expect((await ann.get('/api/inbox').expect(200)).body.items.filter((x: { kind: string }) => x.kind === 'bill_due')).toEqual([]);
    const log = JSON.stringify((await ann.get(`/api/groups/${id}/activity`).expect(200)).body);
    for (const kind of ['bill_created', 'bill_skipped', 'bill_paused']) expect(log).toContain(kind);

    // Removing it keeps the month that was added
    await ann.delete(`/api/groups/${id}/bills/${billId}`).expect(200);
    expect((await ann.get(`/api/groups/${id}/bills`).expect(200)).body).toEqual({ bills: [], due: [] });
    expect((await ann.get(`/api/groups/${id}`).expect(200)).body.expenses).toHaveLength(1);
  });

  it('monthly: due on its day; the owner can remove a bill someone else set up', async () => {
    const ann = await account('ann.rm');
    const bob = await account('bob.rm');
    const { id } = (await ann.post('/api/groups').send({ name: 'Flat 10' }).expect(201)).body;
    await ann.post(`/api/groups/${id}/members`).send({ username: 'bob.rm' }).expect(201);
    await bob.post(`/api/groups/${id}/accept`).expect(200);
    const g = (await bob.get(`/api/groups/${id}`).expect(200)).body;
    const b = g.members.find((m: { name: string }) => m.name === 'bob.rm').id;
    const a = g.members.find((m: { name: string }) => m.name === 'ann.rm').id;
    const day = Number(today.slice(8, 10));
    const { id: billId } = (
      await bob
        .post(`/api/groups/${id}/bills`)
        .send({ amount: 600000, description: 'Rent', paidBy: b, split: 'shares', members: [{ memberId: a, weight: 1 }, { memberId: b, weight: 2 }], every: 'month', day, startDate: today })
        .expect(201)
    ).body;
    const list = (await ann.get(`/api/groups/${id}/bills`).expect(200)).body;
    expect(list.due).toEqual([expect.objectContaining({ billId, date: today, amount: 600000, paidBy: b, canAdd: true, canSkip: true })]);
    expect(list.bills[0]).toMatchObject({ split: 'shares', members: [{ memberId: a, weight: 1 }, { memberId: b, weight: 2 }], canEdit: false, canRemove: true });
    // Ann owns the group: she can skip and remove it, not edit it
    await ann.put(`/api/groups/${id}/bills/${billId}`).send({ amount: 1, description: 'Rent', paidBy: b, members: [{ memberId: b }], every: 'month', day }).expect(403);
    await ann.delete(`/api/groups/${id}/bills/${billId}`).expect(200);
  });
});
