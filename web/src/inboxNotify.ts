/**
 * 3.0.0 Phase D: friend requests, loan requests and group invitations as notifications. There is no push server
 * (no Firebase, by design), so the inbox is checked when the app opens, comes back to the screen, and about once a
 * minute while it's open; each new item becomes one local notification on the phone (Android app) and the More
 * tab shows how many are waiting for you.
 */
import { useEffect, useMemo } from 'react';
import { t } from './i18n';
import { isNative, LocalNotifications } from './native';
import { useInbox, type InboxItem } from './social';

const seenKey = (uid: number) => `bm-inbox-seen:${uid}`;

/** The notification for one inbox item (pure, unit-tested). No names or amounts when app lock is on. */
export function inboxNote(i: InboxItem, fmt: (minor: number) => string, locked: boolean): { title: string; body: string } {
  if (locked) return { title: t('Masrofy'), body: t('You have something new from a friend. Open Masrofy to see it.') };
  const amount = i.amount !== undefined ? fmt(i.amount) : '';
  switch (i.kind) {
    case 'friend_request':
      return { title: t('Friend request'), body: t('{name} wants to be friends on Masrofy.', { name: i.name }) };
    case 'friend_accepted':
      return { title: t('New friend'), body: t('{name} accepted your friend request.', { name: i.name }) };
    case 'loan_asked':
      return { title: t('Loan request'), body: t('{name} asks to borrow {amount}.', { name: i.name, amount }) };
    case 'loan_to_send':
      return { title: t('Loan request'), body: t('You approved {name}’s request for {amount}. Tap "I sent it" once you send it.', { name: i.name, amount }) };
    case 'loan_approved':
      return { title: t('Loan approved'), body: t('{name} approved your request for {amount}.', { name: i.name, amount }) };
    case 'loan_declined':
      return { title: t('Loan request'), body: t('{name} declined your request for {amount}.', { name: i.name, amount }) };
    case 'loan_sent':
      return { title: t('Money sent'), body: t('{name} sent you {amount}. Confirm it arrived.', { name: i.name, amount }) };
    case 'payment_sent':
      return { title: t('Payment to confirm'), body: t('{name} says they paid you {amount} in {group}. Confirm it arrived.', { name: i.name, amount, group: i.group ?? '' }) };
    case 'bill_due':
      return { title: t('Bill due'), body: t('{name} ({amount}) is due in {group}. Add it or skip it.', { name: i.name, amount, group: i.group ?? '' }) };
    case 'group_invite':
      return { title: t('Group invitation'), body: t('You are invited to {group}.', { group: i.name }) };
    default:
      return { title: t('Masrofy'), body: t('You have something new from a friend. Open Masrofy to see it.') };
  }
}

/** Items not notified yet (pure). */
export const newItems = (items: InboxItem[], seen: Set<string>) => items.filter((i) => !seen.has(i.key));

function readSeen(uid: number): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(seenKey(uid)) ?? '[]');
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

let nextId = 0;
/**
 * Keeps the inbox fresh and notifies each new item once (Android app). Returns the inbox items and how many need
 * an answer from me (the More tab badge).
 */
export function useInboxNotices(uid: number, fmt: (minor: number) => string, locked: boolean) {
  const q = useInbox();
  const items = useMemo(() => q.data?.items ?? [], [q.data]);
  useEffect(() => {
    if (!q.data) return;
    const seen = readSeen(uid);
    const fresh = newItems(items, seen);
    if (!fresh.length) return;
    fresh.forEach((i) => seen.add(i.key));
    try {
      localStorage.setItem(seenKey(uid), JSON.stringify([...seen].slice(-300)));
    } catch {
      /* ignore */
    }
    if (!isNative()) return;
    void (async () => {
      const perm = await LocalNotifications.checkPermissions().catch(() => ({ display: 'denied' as const }));
      if (perm.display !== 'granted') return;
      const at = new Date(Date.now() + 1000);
      await LocalNotifications.schedule({
        notifications: fresh.slice(0, 5).map((i) => ({ id: 1_100_000 + (nextId++ % 50_000), ...inboxNote(i, fmt, locked), schedule: { at, allowWhileIdle: true } })),
      }).catch(() => undefined);
    })();
  }, [q.data, items, uid, fmt, locked]);
  return { items, waiting: items.filter((i) => i.action).length };
}
