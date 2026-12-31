/**
 * 3.0.0 Shared budgets (docs/PLAN-3.0.md, Part 2): the maths of splitting and settling, pure and unit-tested.
 * The server applies the same split rules (server/src/split.ts); amounts are minor units.
 */

export type SplitMode = 'equal' | 'shares' | 'exact';

export interface GroupMember { id: number; name: string; role: string; status: 'invited' | 'active' | 'left'; former: boolean; isMe: boolean; balance: number; avatarUrl?: string | null; /** 6.1.9: the person's own colour, the same in every group */ tone?: number }
export interface GroupShare { memberId: number; share: number; weight: number | null }
export interface GroupExpense {
  id: number;
  paidBy: number;
  amount: number;
  description: string;
  date: string;
  split: SplitMode;
  createdBy: number;
  edited: boolean;
  shares: GroupShare[];
  canEdit: boolean;
  /** I already added my share of it to my own budget. */
  inMyBudget: boolean;
}
/** 3.2.0: a repeating shared bill (GET /groups/:id/bills). */
export interface GroupBill {
  id: number;
  paidBy: number;
  createdBy: number;
  amount: number;
  description: string;
  split: SplitMode;
  members: { memberId: number; weight?: number; share?: number }[];
  every: 'month' | 'week';
  /** month: 1–31 (29–31 = the month's last day when shorter); week: 0 = Sunday … 6 = Saturday */
  day: number;
  startDate: string;
  paused: boolean;
  nextDate: string | null;
  canEdit: boolean;
  canRemove: boolean;
}
/** A date of a bill that is due and nobody added or skipped yet ("ask first"). */
export interface GroupBillDue { billId: number; date: string; amount: number; description: string; paidBy: number; canAdd: boolean; canSkip: boolean }
export interface GroupBills { bills: GroupBill[]; due: GroupBillDue[] }

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

/** "Every month on day 1" / "Every week on Monday", as English keys + values for t() (pure, unit-tested). */
export function repeatsKey(b: Pick<GroupBill, 'every' | 'day'>): { key: string; vars: Record<string, string | number> } {
  if (b.every === 'week') return { key: 'Every week on {day}', vars: { day: WEEKDAYS[b.day] ?? '' } };
  if (b.day >= 29) return { key: 'Every month on day {n} (or the last day)', vars: { n: b.day } };
  return { key: 'Every month on day {n}', vars: { n: b.day } };
}

export interface GroupSettlement {
  id: number;
  from: number;
  to: number;
  amount: number;
  date: string;
  note: string;
  recordedBy: number;
  recordedByName: string;
  /** false = "I paid" waiting for the person paid to confirm (two-step, like loans). */
  confirmed: boolean;
  canConfirm: boolean;
  canDelete: boolean;
}
export interface GroupDetail {
  group: { id: number; name: string; currency: string };
  me: { memberId: number; role: 'owner' | 'member'; status: 'active' | 'left' };
  members: GroupMember[];
  expenses: GroupExpense[];
  settlements: GroupSettlement[];
  /** The group's currency is mine, so my share can go into my budget. */
  sameCurrency: boolean;
}
export interface GroupSummary { id: number; name: string; currency: string; role: string; members: number; balance: number; /** The first few, for their pictures (a list saved on the phone before 6.1.0 has none). */ people?: { id: number; name: string; avatarUrl: string | null; tone?: number }[] }
export interface GroupInvitation { id: number; name: string; members: number; invitedBy: string | null }

/** Equal parts or parts by weight; leftover units go to the largest remainders, then to whoever is first. */
export function splitShares(amount: number, weights: number[]): number[] {
  const total = weights.reduce((s, w) => s + w, 0);
  if (amount <= 0 || total <= 0) return weights.map(() => 0);
  const exact = weights.map((w) => (amount * w) / total);
  const shares = exact.map(Math.floor);
  let left = amount - shares.reduce((s, x) => s + x, 0);
  const order = exact.map((x, i) => ({ i, r: x - Math.floor(x) })).sort((a, b) => b.r - a.r || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    shares[i] += 1;
    left -= 1;
  }
  return shares;
}

/** What's still to give out in an "exact amounts" split (negative = too much). */
export const unassigned = (amount: number, shares: number[]) => amount - shares.reduce((s, x) => s + x, 0);

/**
 * The fewest payments that clear every balance (+ = is owed, − = owes): the person who owes most pays the one
 * owed most, until everyone is at 0. Balances add up to 0 by construction.
 */
export function settleUp(balances: { id: number; balance: number }[]): { from: number; to: number; amount: number }[] {
  const owe = balances.filter((b) => b.balance < 0).map((b) => ({ id: b.id, left: -b.balance }));
  const owed = balances.filter((b) => b.balance > 0).map((b) => ({ id: b.id, left: b.balance }));
  const out: { from: number; to: number; amount: number }[] = [];
  for (;;) {
    owe.sort((a, b) => b.left - a.left || a.id - b.id);
    owed.sort((a, b) => b.left - a.left || a.id - b.id);
    const d = owe[0];
    const c = owed[0];
    if (!d || !c || d.left <= 0 || c.left <= 0) break;
    const amount = Math.min(d.left, c.left);
    out.push({ from: d.id, to: c.id, amount });
    d.left -= amount;
    c.left -= amount;
    if (d.left === 0) owe.shift();
    if (c.left === 0) owed.shift();
  }
  return out;
}

/** 3.0.0 Phase E: a steady pastel per person, by user id (Friends) or the `tone` the server sends (groups), so a person keeps one colour. The server's TONES in groups.ts is this list's length. */
const TONES = ['sky', 'mint', 'sand', 'lavender', 'coral', 'pink'] as const;
export const toneFor = (id: number) => TONES[Math.abs(id) % TONES.length];

/** Latin names inside Arabic sentences keep their own direction (Unicode first-strong isolate). */
export const iso = (s: string) => `⁨${s}⁩`;

/** My share of an expense (0 when I'm not in it). */
export const myShare = (e: GroupExpense, me: number) => e.shares.find((s) => s.memberId === me)?.share ?? 0;
