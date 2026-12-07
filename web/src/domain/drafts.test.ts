import { describe, expect, it } from 'vitest';
import { buildDrafts, draftKey, maybeAdded, senderKey, sourceFor, type CaptureSource, type RawAlert } from './drafts';

const sources: CaptureSource[] = [
  { id: 's1', kind: 'sms', match: 'MyBank', label: 'My bank', accountId: 7, enabled: true },
  { id: 's2', kind: 'app', match: 'com.example.instapay', label: 'InstaPay', accountId: null, enabled: true },
  { id: 's3', kind: 'sms', match: '+20 100 123 4567', label: 'Wallet', accountId: 9, enabled: true },
];
const T = Date.UTC(2026, 11, 5, 10, 0);
const sms = (id: string, text: string, time = T, source = 'MYBANK'): RawAlert => ({ id, kind: 'sms', source, text, time });
const app = (id: string, text: string, time = T): RawAlert => ({ id, kind: 'app', source: 'com.example.instapay', text, time });

describe('drafts', () => {
  it('matches senders the way the phone does', () => {
    expect(senderKey('My-Bank')).toBe('mybank');
    expect(senderKey('+20 100 123 4567')).toBe('01234567');
    expect(sourceFor({ kind: 'sms', source: '01001234567' }, sources)?.label).toBe('Wallet');
    expect(sourceFor({ kind: 'app', source: 'com.other' }, sources)).toBeUndefined();
  });

  it('merges one payment told by two sources, keeps two equal payments from one source', () => {
    const { drafts, ignored } = buildDrafts(
      [
        sms('a', 'Your card was charged EGP 250.00 at CAFE NILE on 05/12', T),
        app('b', 'You sent EGP 250 to Cafe Nile', T + 2 * 60_000),
        sms('c', 'Your card was charged EGP 250.00 at CAFE NILE on 05/12', T + 5 * 60_000),
        sms('d', 'Your OTP is 123456', T),
      ],
      sources,
    );
    expect(ignored).toEqual(['d']);
    expect(drafts).toHaveLength(2);
    const merged = drafts.find((d) => d.ids.length === 2)!;
    expect(merged.ids.sort()).toEqual(['a', 'b']);
    expect(merged.sources).toEqual(['My bank', 'InstaPay']);
    expect(merged.accountId).toBe(7);
    expect(merged.key).toBe(draftKey(['b', 'a']));
    expect(merged.key).toMatch(/^cap-[a-z0-9]{8,}$/);
  });

  it('does not merge outside 10 minutes or across directions', () => {
    const { drafts } = buildDrafts(
      [sms('a', 'Your card was charged EGP 100 at Shop', T), app('b', 'You sent EGP 100 to Shop', T + 11 * 60_000), app('c', 'You received EGP 100 from Sara', T + 60_000)],
      sources,
    );
    expect(drafts).toHaveLength(3);
    expect(drafts[0].ids).toEqual(['b']); // newest first
  });

  it('flags what looks already logged', () => {
    const { drafts } = buildDrafts([sms('a', 'Your card was charged EGP 100 at Shop', new Date(2026, 11, 5, 12).getTime())], sources);
    expect(maybeAdded(drafts[0], [{ date: '2026-12-05', amount: 10000 }])).toBe(true);
    expect(maybeAdded(drafts[0], [{ date: '2026-12-04', amount: 10000 }])).toBe(false);
  });
});
