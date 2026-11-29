/** 3.0.0 Shared budgets (docs/PLAN-3.0.md, Part 2), Phase C: groups, invites, shared expenses, balances, isolation. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createPgliteDb, type Db } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { splitAmount } from '../src/split.js';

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
const memberId = (g: { members: { name: string; id: number }[] }, name: string) => g.members.find((m) => m.name === name)!.id;

describe('splitAmount', () => {
  it('equal, by shares and exact amounts always add up to the total', () => {
    expect(splitAmount(1000, 'equal', [{ memberId: 1 }, { memberId: 2 }, { memberId: 3 }]).map((s) => s.share)).toEqual([334, 333, 333]);
    expect(splitAmount(100, 'shares', [{ memberId: 1, weight: 2 }, { memberId: 2, weight: 1 }]).map((s) => s.share)).toEqual([67, 33]);
    expect(splitAmount(500, 'exact', [{ memberId: 1, share: 200 }, { memberId: 2, share: 300 }]).map((s) => s.share)).toEqual([200, 300]);
    expect(() => splitAmount(500, 'exact', [{ memberId: 1, share: 200 }, { memberId: 2, share: 200 }])).toThrow(/add up/);
    expect(() => splitAmount(500, 'equal', [{ memberId: 1 }, { memberId: 1 }])).toThrow(/once/);
    expect(() => splitAmount(500, 'shares', [{ memberId: 1 }])).toThrow(/share/);
  });
});

describe('groups', () => {
  it('create, invite by username, accept, split an expense and see balances', async () => {
    const ann = await account('ann.g');
    const bob = await account('bob.g');
    const { id } = (await ann.post('/api/groups').send({ name: 'Flat 4B' }).expect(201)).body;
    let list = (await ann.get('/api/groups').expect(200)).body;
    expect(list.groups).toEqual([expect.objectContaining({ id, name: 'Flat 4B', role: 'owner', members: 1, balance: 0 })]);

    // Exact username only; the invited person must accept before they see anything
    await ann.post(`/api/groups/${id}/members`).send({ username: 'nobody.here' }).expect(404);
    await ann.post(`/api/groups/${id}/members`).send({ username: 'BOB.G' }).expect(201);
    await ann.post(`/api/groups/${id}/members`).send({ username: 'bob.g' }).expect(409);
    list = (await bob.get('/api/groups').expect(200)).body;
    expect(list.groups).toEqual([]);
    expect(list.invitations).toEqual([{ id, name: 'Flat 4B', members: 1, invitedBy: 'ann.g' }]);
    await bob.get(`/api/groups/${id}`).expect(404);
    await bob.post(`/api/groups/${id}/accept`).expect(200);

    const g = (await bob.get(`/api/groups/${id}`).expect(200)).body;
    expect(g.members.map((m: { name: string }) => m.name)).toEqual(['ann.g', 'bob.g']);
    const a = memberId(g, 'ann.g');
    const b = memberId(g, 'bob.g');

    // Ann paid 300, split equally; Bob paid 100 split 2:1 (Bob 2 parts)
    await ann.post(`/api/groups/${id}/expenses`).send({ amount: 30000, description: 'Groceries', date: today, paidBy: a, members: [{ memberId: a }, { memberId: b }] }).expect(201);
    await bob
      .post(`/api/groups/${id}/expenses`)
      .send({ amount: 10000, description: 'Internet', date: today, paidBy: b, split: 'shares', members: [{ memberId: b, weight: 2 }, { memberId: a, weight: 1 }] })
      .expect(201);
    // Exact amounts must add up
    await ann
      .post(`/api/groups/${id}/expenses`)
      .send({ amount: 5000, date: today, paidBy: a, split: 'exact', members: [{ memberId: a, share: 1000 }, { memberId: b, share: 1000 }] })
      .expect(400);

    const after = (await ann.get(`/api/groups/${id}`).expect(200)).body;
    // Ann: +30000 − 15000 − 3333 = 11667; Bob: −11667
    expect(after.members.map((m: { balance: number }) => m.balance)).toEqual([11667, -11667]);
    expect(after.expenses).toHaveLength(2);
    expect((await bob.get('/api/groups').expect(200)).body.groups[0].balance).toBe(-11667);
  });

  it('invite links: one code, shown once, normalised, revocable; only the owner makes them', async () => {
    const owner = await account('own.link');
    const cara = await account('cara.link');
    const dan = await account('dan.link');
    const { id } = (await owner.post('/api/groups').send({ name: 'Dahab trip' }).expect(201)).body;
    const inv = (await owner.post(`/api/groups/${id}/invites`).expect(201)).body;
    expect(inv.code).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    expect((await owner.get(`/api/groups/${id}/invites`).expect(200)).body.links).toEqual([expect.objectContaining({ id: inv.id, uses: 0 })]);

    const typed = inv.code.toLowerCase().replace('-', ' ');
    expect((await cara.get(`/api/invites/${encodeURIComponent(typed)}`).expect(200)).body).toEqual({ groupId: id, name: 'Dahab trip', members: 1, alreadyMember: false });
    expect((await cara.post(`/api/invites/${inv.code}/join`).expect(200)).body).toEqual({ id });
    await cara.post(`/api/invites/${inv.code}/join`).expect(200); // joining twice is harmless
    expect((await owner.get(`/api/groups/${id}`).expect(200)).body.members).toHaveLength(2);

    // Members can't make invites; a wrong code says the same as a revoked one
    await cara.post(`/api/groups/${id}/invites`).expect(403);
    await dan.get('/api/invites/AAAAA-BBBBB').expect(404);
    await owner.delete(`/api/groups/${id}/invites/${inv.id}`).expect(200);
    await dan.post(`/api/invites/${inv.code}/join`).expect(404);
    await dan.get(`/api/groups/${id}`).expect(404);
  });

  it('outsiders get 404 on every group route; members change only what they added or paid', async () => {
    const own = await account('own.iso');
    const mem = await account('mem.iso');
    const out = await account('out.iso');
    const { id } = (await own.post('/api/groups').send({ name: 'Study snacks' }).expect(201)).body;
    const code = (await own.post(`/api/groups/${id}/invites`).expect(201)).body.code;
    await mem.post(`/api/invites/${code}/join`).expect(200);
    const g = (await own.get(`/api/groups/${id}`).expect(200)).body;
    const o = memberId(g, 'own.iso');
    const m = memberId(g, 'mem.iso');
    const { id: eid } = (await own.post(`/api/groups/${id}/expenses`).send({ amount: 6000, date: today, paidBy: o, members: [{ memberId: o }, { memberId: m }] }).expect(201)).body;
    const body = { amount: 1, date: today, paidBy: o, members: [{ memberId: o }] };

    await out.get(`/api/groups/${id}`).expect(404);
    await out.put(`/api/groups/${id}`).send({ name: 'Mine now' }).expect(404);
    await out.post(`/api/groups/${id}/expenses`).send(body).expect(404);
    await out.put(`/api/groups/${id}/expenses/${eid}`).send(body).expect(404);
    await out.delete(`/api/groups/${id}/expenses/${eid}`).expect(404);
    await out.get(`/api/groups/${id}/invites`).expect(404);
    await out.post(`/api/groups/${id}/invites`).expect(404);
    await out.post(`/api/groups/${id}/members`).send({ username: 'out.iso' }).expect(404);
    await out.post(`/api/groups/${id}/accept`).expect(404);
    expect((await out.get('/api/groups').expect(200)).body).toEqual({ groups: [], invitations: [] });
    // An outsider can't be put into a split either
    const outsider = (await out.post('/api/groups').send({ name: 'Other' }).expect(201)).body.id;
    const otherMember = memberId((await out.get(`/api/groups/${outsider}`).expect(200)).body, 'out.iso');
    await own.post(`/api/groups/${id}/expenses`).send({ ...body, members: [{ memberId: otherMember }] }).expect(400);

    await mem.put(`/api/groups/${id}/expenses/${eid}`).send(body).expect(403);
    await mem.delete(`/api/groups/${id}/expenses/${eid}`).expect(403);
    await mem.put(`/api/groups/${id}`).send({ name: 'Renamed' }).expect(403);
    await own.put(`/api/groups/${id}/expenses/${eid}`).send({ ...body, amount: 8000, members: [{ memberId: o }, { memberId: m }] }).expect(200);
    const edited = (await mem.get(`/api/groups/${id}`).expect(200)).body;
    expect(edited.expenses[0]).toMatchObject({ amount: 8000, edited: true, canEdit: false });
    await own.delete(`/api/groups/${id}/expenses/${eid}`).expect(200);
    expect((await mem.get(`/api/groups/${id}`).expect(200)).body.expenses).toEqual([]);
    // Every change is in the activity log
    const kinds = (await db.query('SELECT kind FROM group_activity WHERE group_id = $1 ORDER BY id', [id])).rows.map((x) => x.kind);
    expect(kinds).toEqual(['created', 'invite_link', 'joined', 'expense_added', 'expense_edited', 'expense_deleted']);
  });

  it('a deleted account stays in the group as a former member, with its amounts', async () => {
    const own = await account('own.del');
    const gone = await account('gone.del');
    const { id } = (await own.post('/api/groups').send({ name: 'Trip' }).expect(201)).body;
    await own.post(`/api/groups/${id}/members`).send({ username: 'gone.del' }).expect(201);
    await gone.post(`/api/groups/${id}/accept`).expect(200);
    const g = (await own.get(`/api/groups/${id}`).expect(200)).body;
    const o = memberId(g, 'own.del');
    const x = memberId(g, 'gone.del');
    await gone.post(`/api/groups/${id}/expenses`).send({ amount: 4000, date: today, paidBy: x, members: [{ memberId: o }, { memberId: x }] }).expect(201);
    await gone.post('/api/auth/delete-account').send({ password: 'long-enough-pass' }).expect(204);

    const after = (await own.get(`/api/groups/${id}`).expect(200)).body;
    expect(after.members.find((m: { id: number }) => m.id === x)).toMatchObject({ name: 'gone.del', former: true, balance: 2000 });
    expect(after.members.find((m: { id: number }) => m.id === o).balance).toBe(-2000);
    // Former members can't be put in new expenses
    await own.post(`/api/groups/${id}/expenses`).send({ amount: 100, date: today, paidBy: o, members: [{ memberId: x }] }).expect(400);
  });

  it('declining an invitation removes it; the owner can take one back', async () => {
    const own = await account('own.dec');
    await account('eve.dec');
    const fay = await account('fay.dec');
    const { id } = (await own.post('/api/groups').send({ name: 'Gym' }).expect(201)).body;
    const e = (await own.post(`/api/groups/${id}/members`).send({ username: 'eve.dec' }).expect(201)).body;
    await own.post(`/api/groups/${id}/members`).send({ username: 'fay.dec' }).expect(201);
    expect((await own.get(`/api/groups/${id}/invites`).expect(200)).body.invited.map((i: { name: string }) => i.name)).toEqual(['eve.dec', 'fay.dec']);
    await own.delete(`/api/groups/${id}/members/${e.memberId}`).expect(200);
    await fay.post(`/api/groups/${id}/decline`).expect(200);
    expect((await own.get(`/api/groups/${id}/invites`).expect(200)).body.invited).toEqual([]);
    expect((await fay.get('/api/groups').expect(200)).body.invitations).toEqual([]);
  });
});
