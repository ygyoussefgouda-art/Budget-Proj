import { parseAlert } from './alerts';
import { fnv } from './statement';

/**
 * 5.0.0: payment alerts the phone kept (bank SMS, InstaPay or wallet notifications) become drafts the user
 * confirms. Pure: the page feeds in what the native side kept and the user's sources.
 */

export interface CaptureSource {
  id: string;
  kind: 'app' | 'sms';
  /** A package name for an app, the sender (name or number) for SMS. */
  match: string;
  label: string;
  /** The account its payments go to, or null for the usual one. */
  accountId: number | null;
  enabled: boolean;
}

export interface RawAlert {
  id: string;
  kind: 'app' | 'sms';
  source: string;
  text: string;
  time: number;
}

export interface Draft {
  /** Stable while the same alerts stay; also the expense's clientId. */
  key: string;
  /** Every alert in this draft (two alerts for one payment merge). */
  ids: string[];
  amount: number;
  currency: string;
  direction: 'out' | 'in';
  merchant: string;
  /** Epoch ms of the first alert. */
  time: number;
  /** Labels of the sources, e.g. "Bank SMS · InstaPay". */
  sources: string[];
  accountId: number | null;
}

/** Same rule as the phone (CaptureStore.senderKey): letters and digits only, a phone number by its last 8 digits. */
export function senderKey(s: string): string {
  let k = s.toLowerCase().replace(/[^a-z0-9؀-ۿ]/g, '');
  if (/^\d{8,}$/.test(k)) k = k.slice(-8);
  return k;
}

export function sourceFor(a: Pick<RawAlert, 'kind' | 'source'>, sources: CaptureSource[]): CaptureSource | undefined {
  if (a.kind === 'app') return sources.find((s) => s.kind === 'app' && s.match === a.source);
  const k = senderKey(a.source);
  return k ? sources.find((s) => s.kind === 'sms' && senderKey(s.match) === k) : undefined;
}

/** Alerts for one payment from two places (a bank SMS and the InstaPay notification) arrive within minutes. */
export const MERGE_WINDOW_MS = 10 * 60_000;

export const draftKey = (ids: string[]) => {
  const text = [...ids].sort().join('|');
  return `cap-${fnv(text, 2166136261)}${fnv(text, 374761393)}`;
};

/**
 * Parse and merge. Alerts that aren't payments (codes, offers, balance notices) come back in `ignored` so the
 * page can let the phone forget them. Newest draft first.
 */
export function buildDrafts(alerts: RawAlert[], sources: CaptureSource[]): { drafts: Draft[]; ignored: string[] } {
  const ignored: string[] = [];
  const drafts: (Draft & { kinds: string[] })[] = [];
  for (const a of [...alerts].sort((x, y) => x.time - y.time)) {
    const p = parseAlert(a.text);
    if (!p) {
      ignored.push(a.id);
      continue;
    }
    const src = sourceFor(a, sources);
    const where = `${a.kind}:${a.kind === 'sms' ? senderKey(a.source) : a.source}`;
    const label = src?.label || a.source;
    const same = drafts.find(
      (d) =>
        d.amount === p.amount &&
        d.currency === p.currency &&
        d.direction === p.direction &&
        Math.abs(a.time - d.time) <= MERGE_WINDOW_MS &&
        // Two equal payments from the same place are two payments (two coffees), not one.
        !d.kinds.includes(where),
    );
    if (same) {
      same.ids.push(a.id);
      same.kinds.push(where);
      if (!same.sources.includes(label)) same.sources.push(label);
      if (!same.merchant && p.merchant) same.merchant = p.merchant;
      if (same.accountId === null && src?.accountId != null) same.accountId = src.accountId;
      continue;
    }
    drafts.push({
      key: '',
      ids: [a.id],
      kinds: [where],
      amount: p.amount,
      currency: p.currency,
      direction: p.direction,
      merchant: p.merchant,
      time: a.time,
      sources: [label],
      accountId: src?.accountId ?? null,
    });
  }
  return {
    drafts: drafts
      .map(({ kinds: _kinds, ...d }) => ({ ...d, key: draftKey(d.ids) }))
      .sort((x, y) => y.time - x.time),
    ignored,
  };
}

const pad = (n: number) => String(n).padStart(2, '0');
/** The phone's own date and time of an alert. */
export function localDateTime(ms: number): { date: string; time: string } {
  const d = new Date(ms);
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}

/** Something with the same amount on the same day was already logged (by hand, or from a statement). */
export function maybeAdded(d: Draft, logged: { date: string; amount: number }[]): boolean {
  const { date } = localDateTime(d.time);
  return logged.some((e) => e.date === date && e.amount === d.amount);
}
