import { describe, expect, it } from 'vitest';
import { inboxNote, newItems } from './inboxNotify';

const fmt = (m: number) => `${m / 100} EGP`;

describe('inbox notifications', () => {
  it('says who and how much, once per item', () => {
    const items = [
      { key: 'la:1', kind: 'loan_asked', name: 'omar', amount: 50000, id: 1, action: true },
      { key: 'fr:2', kind: 'friend_request', name: 'sara', id: 2, action: true },
    ];
    expect(inboxNote(items[0], fmt, false)).toEqual({ title: 'Loan request', body: 'omar asks to borrow 500 EGP.' });
    expect(inboxNote({ key: 'ls:3', kind: 'loan_sent', name: 'omar', amount: 30000, id: 3, action: true }, fmt, false).body).toBe('omar sent you 300 EGP. Confirm it arrived.');
    expect(newItems(items, new Set(['la:1'])).map((i) => i.key)).toEqual(['fr:2']);
  });
  it('3.2.0: a repeating group bill that is due', () => {
    const due = { key: 'gb:4:2026-12-01', kind: 'bill_due', name: 'Rent', amount: 600000, id: 9, group: 'Flat 4B', action: true };
    expect(inboxNote(due, fmt, false)).toEqual({ title: 'Bill due', body: 'Rent (6000 EGP) is due in Flat 4B. Add it or skip it.' });
    expect(inboxNote(due, fmt, true).body).not.toMatch(/Rent|6000|Flat/);
  });
  it('shows no names or amounts on the lock screen when app lock is on', () => {
    const n = inboxNote({ key: 'la:1', kind: 'loan_asked', name: 'omar', amount: 50000, id: 1, action: true }, fmt, true);
    expect(n.body).not.toMatch(/omar|500/);
  });
});
