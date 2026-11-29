/** 3.0.0 Phase D (docs/PLAN-3.0.md, Part 3): friends, linked loans, loan requests, group settle-up and leaving. */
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
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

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
async function friends(x: { a: request.Agent }, yName: string, y: { a: request.Agent }) {
  await x.a.post('/api/friends').send({ username: yName }).expect(201);
  const inc = (await y.a.get('/api/friends').expect(200)).body.incoming[0];
  await y.a.post(`/api/friends/${inc.id}/accept`).expect(200);
}
const loans = async (x: { a: request.Agent }) => (await x.a.get(`/api/state?month=${month}`).expect(200)).body.loans;

describe('friends', () => {
  it('request by exact username, accept, asking back accepts, unfriend', async () => {
    const ann = await account('ann.f');
    const bob = await account('bob.f');
    const cy = await account('cy.f');
    await ann.a.post('/api/friends').send({ username: 'nobody.f' }).expect(404);
    await ann.a.post('/api/friends').send({ username: 'ann.f' }).expect(400);
    expect((await ann.a.post('/api/friends').send({ username: 'BOB.F' }).expect(201)).body).toEqual({ status: 'pending', username: 'bob.f' });
    await ann.a.post('/api/friends').send({ username: 'bob.f' }).expect(409);
    expect((await ann.a.get('/api/friends').expect(200)).body.outgoing).toEqual([expect.objectContaining({ username: 'bob.f', userId: bob.id })]);
    const inc = (await bob.a.get('/api/friends').expect(200)).body.incoming;
    expect(inc).toEqual([expect.objectContaining({ username: 'ann.f' })]);
    expect((await bob.a.get('/api/inbox').expect(200)).body.items).toEqual([expect.objectContaining({ kind: 'friend_request', name: 'ann.f', action: true })]);
    await cy.a.post(`/api/friends/${inc[0].id}/accept`).expect(404); // not theirs to accept
    await bob.a.post(`/api/friends/${inc[0].id}/accept`).expect(200);
    expect((await ann.a.get('/api/friends').expect(200)).body.friends).toEqual([expect.objectContaining({ username: 'bob.f' })]);

    // Cy asks Bob; Bob asking Cy back accepts it
    await cy.a.post('/api/friends').send({ username: 'bob.f' }).expect(201);
    expect((await bob.a.post('/api/friends').send({ username: 'cy.f' }).expect(201)).body.status).toBe('accepted');
    const f = (await bob.a.get('/api/friends').expect(200)).body.friends;
    expect(f.map((x: { username: string }) => x.username)).toEqual(['ann.f', 'cy.f']);
    await bob.a.delete(`/api/friends/${f[1].id}`).expect(200);
    expect((await cy.a.get('/api/friends').expect(200)).body.friends).toEqual([]);
  });
});

describe('linked loans', () => {
  it('one record both friends see, flipped; only the writer changes it; not without being friends', async () => {
    const ann = await account('ann.l');
    const bob = await account('bob.l');
    const cy = await account('cy.l');
    await friends(ann, 'bob.l', bob);
    await ann.a.post('/api/loans').send({ date: today, person: 'whatever', borrowed: false, repayment: false, amount: 50000, friendId: cy.id }).expect(400);
    const lent = (await ann.a.post('/api/loans').send({ date: today, person: 'x', borrowed: false, repayment: false, amount: 50000, friendId: bob.id }).expect(201)).body;
    expect(lent).toMatchObject({ person: 'bob.l', borrowed: false, linked: { mine: true } });

    expect(await loans(bob)).toEqual([expect.objectContaining({ id: lent.id, person: 'ann.l', borrowed: true, repayment: false, amount: 50000, linked: { mine: false } })]);
    // Bob pays back 200 on the same link: Ann sees "received back"
    await bob.a.post('/api/loans').send({ date: today, person: 'ann.l', borrowed: true, repayment: true, amount: 20000, friendId: ann.id }).expect(201);
    expect((await loans(ann)).map((l: { borrowed: boolean; repayment: boolean; amount: number }) => [l.borrowed, l.repayment, l.amount])).toEqual([
      [false, false, 50000],
      [false, true, 20000],
    ]);
    // Bob can't change or delete Ann's entry; renaming a friend is refused
    await bob.a.put(`/api/loans/${lent.id}`).send({ date: today, person: 'ann.l', borrowed: true, repayment: false, amount: 1 }).expect(404);
    await bob.a.delete(`/api/loans/${lent.id}`).expect(404);
    await ann.a.put('/api/loan-people').send({ borrowed: false, from: 'bob.l', to: 'Bobby' }).expect(400);
    expect(await loans(cy)).toEqual([]);

    // Ann deletes her account: Bob keeps his side as his own entries
    await ann.a.post('/api/auth/delete-account').send({ password: 'long-enough-pass' }).expect(204);
    const left = await loans(bob);
    expect(left.map((l: { person: string; borrowed: boolean; repayment: boolean; amount: number }) => [l.person, l.borrowed, l.repayment, l.amount]).sort()).toEqual(
      [
        ['ann.l', true, false, 50000],
        ['ann.l', true, true, 20000],
      ].sort(),
    );
  });
});

describe('loan requests', () => {
  it('ask → approve → screenshot → sent (linked loan) → received; only the two can see it', async () => {
    const ann = await account('ann.r');
    const bob = await account('bob.r');
    const cy = await account('cy.r');
    await friends(ann, 'bob.r', bob);
    await bob.a.post('/api/loan-requests').send({ friendId: cy.id, amount: 30000 }).expect(400); // not friends
    const { id } = (await bob.a.post('/api/loan-requests').send({ friendId: ann.id, amount: 30000, note: 'Rent' }).expect(201)).body;

    expect((await ann.a.get('/api/inbox').expect(200)).body.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'loan_asked', name: 'bob.r', amount: 30000, id })]),
    );
    await bob.a.post(`/api/loan-requests/${id}/answer`).send({ approve: true }).expect(403);
    await cy.a.post(`/api/loan-requests/${id}/answer`).send({ approve: true }).expect(404);
    await ann.a.post(`/api/loan-requests/${id}/sent`).expect(409); // not approved yet
    await ann.a.post(`/api/loan-requests/${id}/answer`).send({ approve: true }).expect(200);
    await ann.a.put(`/api/loan-requests/${id}/proof`).set('Content-Type', 'application/octet-stream').send(Buffer.from('not an image')).expect(415);
    await ann.a.put(`/api/loan-requests/${id}/proof`).set('Content-Type', 'application/octet-stream').send(PNG).expect(200);
    await ann.a.post(`/api/loan-requests/${id}/sent`).expect(200);

    expect(await loans(bob)).toEqual([expect.objectContaining({ person: 'ann.r', borrowed: true, amount: 30000, note: 'Rent', linked: { mine: false } })]);
    expect((await bob.a.get('/api/inbox').expect(200)).body.items).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'loan_sent', name: 'ann.r' })]));
    const proof = await bob.a.get(`/api/loan-requests/${id}/proof`).expect(200);
    expect(proof.headers['content-type']).toBe('image/png');
    await cy.a.get(`/api/loan-requests/${id}/proof`).expect(404);
    expect((await cy.a.get('/api/loan-requests').expect(200)).body.requests).toEqual([]);
    await bob.a.post(`/api/loan-requests/${id}/received`).expect(200);
    expect((await bob.a.get('/api/loan-requests').expect(200)).body.requests[0]).toMatchObject({ status: 'received', hasProof: true, incoming: false, friend: 'ann.r' });
  });

  it('"not received" takes the loan back; decline and cancel', async () => {
    const ann = await account('ann.n');
    const bob = await account('bob.n');
    await friends(ann, 'bob.n', bob);
    const { id } = (await bob.a.post('/api/loan-requests').send({ friendId: ann.id, amount: 10000 }).expect(201)).body;
    await ann.a.post(`/api/loan-requests/${id}/answer`).send({ approve: true }).expect(200);
    await ann.a.post(`/api/loan-requests/${id}/sent`).expect(200);
    expect(await loans(bob)).toHaveLength(1);
    await bob.a.post(`/api/loan-requests/${id}/not-received`).expect(200);
    expect(await loans(bob)).toEqual([]);
    expect((await ann.a.get('/api/loan-requests').expect(200)).body.requests[0].status).toBe('approved');

    const two = (await bob.a.post('/api/loan-requests').send({ friendId: ann.id, amount: 5000 }).expect(201)).body.id;
    await ann.a.post(`/api/loan-requests/${two}/answer`).send({ approve: false, reason: 'Not this month' }).expect(200);
    expect((await bob.a.get('/api/inbox').expect(200)).body.items).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'loan_declined' })]));
    const three = (await bob.a.post('/api/loan-requests').send({ friendId: ann.id, amount: 5000 }).expect(201)).body.id;
    await bob.a.post(`/api/loan-requests/${three}/cancel`).expect(200);
    await ann.a.post(`/api/loan-requests/${three}/answer`).send({ approve: true }).expect(409);
  });
});

describe('groups, Phase D', () => {
  it('settle up, my share in my budget follows edits, activity, leaving', async () => {
    const ann = await account('ann.s');
    const bob = await account('bob.s');
    const gid = (await ann.a.post('/api/groups').send({ name: 'Flat' }).expect(201)).body.id;
    await ann.a.post(`/api/groups/${gid}/members`).send({ username: 'bob.s' }).expect(201);
    await bob.a.post(`/api/groups/${gid}/accept`).expect(200);
    const g = (await ann.a.get(`/api/groups/${gid}`).expect(200)).body;
    const [a, b] = g.members.map((m: { id: number }) => m.id);
    const eid = (await ann.a.post(`/api/groups/${gid}/expenses`).send({ amount: 30000, description: 'Rent', date: today, paidBy: a, members: [{ memberId: a }, { memberId: b }] }).expect(201)).body.id;

    // Bob adds his share to his own budget
    const cat = (await bob.a.post('/api/categories').send({ name: 'Shared', month }).expect(201)).body.id;
    await bob.a.post(`/api/groups/${gid}/expenses/${eid}/budget`).send({ categoryId: cat }).expect(201);
    await bob.a.post(`/api/groups/${gid}/expenses/${eid}/budget`).send({ categoryId: cat }).expect(201); // twice = once
    const mine = async () => (await bob.a.get(`/api/state?month=${month}`).expect(200)).body.expenses.map((e: { amount: number }) => e.amount);
    expect(await mine()).toEqual([15000]);
    expect((await bob.a.get(`/api/groups/${gid}`).expect(200)).body.expenses[0].inMyBudget).toBe(true);
    await ann.a.put(`/api/groups/${gid}/expenses/${eid}`).send({ amount: 40000, date: today, paidBy: a, members: [{ memberId: a }, { memberId: b }] }).expect(200);
    expect(await mine()).toEqual([20000]);

    // Bob can't leave owing money; he settles, and everything is square
    await bob.a.post(`/api/groups/${gid}/leave`).expect(409);
    await ann.a.post(`/api/groups/${gid}/settlements`).send({ from: a, to: a, amount: 100, date: today }).expect(400);
    // Two-step: Bob's "I paid" waits for Ann; it counts once she confirms
    const s = (await bob.a.post(`/api/groups/${gid}/settlements`).send({ from: b, to: a, amount: 20000, date: today, note: 'InstaPay' }).expect(201)).body;
    expect(s).toMatchObject({ confirmed: false, allSettled: false });
    let annView = (await ann.a.get(`/api/groups/${gid}`).expect(200)).body;
    expect(annView.members.map((m: { balance: number }) => m.balance)).toEqual([20000, -20000]);
    expect(annView.settlements).toEqual([expect.objectContaining({ from: b, to: a, amount: 20000, confirmed: false, canConfirm: true, recordedByName: 'bob.s' })]);
    expect((await ann.a.get('/api/inbox').expect(200)).body.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'payment_sent', name: 'bob.s', amount: 20000, group: 'Flat' })]),
    );
    await bob.a.post(`/api/groups/${gid}/settlements/${annView.settlements[0].id}/confirm`).expect(403);
    expect((await ann.a.post(`/api/groups/${gid}/settlements/${annView.settlements[0].id}/confirm`).expect(200)).body.allSettled).toBe(true);
    const after = (await ann.a.get(`/api/groups/${gid}`).expect(200)).body;
    expect(after.members.map((m: { balance: number }) => m.balance)).toEqual([0, 0]);
    expect(after.settlements).toEqual([expect.objectContaining({ confirmed: true, canConfirm: false, canDelete: true })]);

    // Deleting the shared expense takes Bob's budget entry with it
    await ann.a.delete(`/api/groups/${gid}/expenses/${eid}`).expect(200);
    expect(await mine()).toEqual([]);
    const kinds = (await bob.a.get(`/api/groups/${gid}/activity`).expect(200)).body.activity.map((x: { kind: string }) => x.kind);
    expect(kinds.slice(0, 4)).toEqual(['expense_deleted', 'settled', 'payment_sent', 'expense_edited']);

    // With the bill gone, the payment is undone too, by Ann (who confirmed it), not Bob: both are at 0 again
    await bob.a.delete(`/api/groups/${gid}/settlements/${after.settlements[0].id}`).expect(403);
    await ann.a.delete(`/api/groups/${gid}/settlements/${after.settlements[0].id}`).expect(200);
    annView = (await ann.a.get(`/api/groups/${gid}`).expect(200)).body;
    expect(annView.members.map((m: { balance: number }) => m.balance)).toEqual([0, 0]);
    await ann.a.post(`/api/groups/${gid}/leave`).expect(200); // the owner leaves at 0; Bob becomes owner
    const bobView = (await bob.a.get(`/api/groups/${gid}`).expect(200)).body;
    expect(bobView.me.role).toBe('owner');
    expect(bobView.members.find((m: { id: number }) => m.id === a)).toMatchObject({ former: true });
    expect((await ann.a.get('/api/groups').expect(200)).body.groups).toEqual([]);
    await ann.a.post(`/api/groups/${gid}/expenses`).send({ amount: 1, date: today, paidBy: a, members: [{ memberId: a }] }).expect(404);
  });
});
