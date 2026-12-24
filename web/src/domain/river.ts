/**
 * 6.1.0 (owner's pick, "the river"): a month's money as one river that splits into a stream for each place it went.
 * A stream's width is its share. Pure maths, unit-tested; amounts are minor units, distances are pixels.
 */
export type StreamKind = 'category' | 'rest' | 'saved' | 'repaid' | 'left';
export interface Stream { kind: StreamKind; name: string; amount: number; catId?: number }

interface MonthMoney {
  rows: { catId: number | null; name: string; actual: number }[];
  netSaved: number;
  repaid: number;
  income: number;
  moneyLeft: number;
}

/** The biggest categories one by one, the small ones together, then savings, loans paid back and what is left. */
export function streams(s: MonthMoney, top = 3): Stream[] {
  const cats = s.rows.filter((r) => r.catId !== null && r.actual > 0).sort((a, b) => b.actual - a.actual);
  // One category alone in "Everything else" would only hide its name
  const shown = cats.length === top + 1 ? cats : cats.slice(0, top);
  const rest = cats.slice(shown.length).reduce((sum, r) => sum + r.actual, 0);
  const out: Stream[] = shown.map((r) => ({ kind: 'category', name: r.name, amount: r.actual, catId: r.catId! }));
  if (rest > 0) out.push({ kind: 'rest', name: '', amount: rest });
  if (s.netSaved > 0) out.push({ kind: 'saved', name: '', amount: s.netSaved });
  if (s.repaid > 0) out.push({ kind: 'repaid', name: '', amount: s.repaid });
  if (s.income > 0 && s.moneyLeft > 0) out.push({ kind: 'left', name: '', amount: s.moneyLeft });
  return out;
}

const MIN_SLOT = 42; // room for a name and its amount
const GAP = 9;
const BODY = 369; // how thick the whole river is

/** Where each stream leaves the river (`from`) and where it ends (`to`), its thickness, and the picture's height. */
export function riverLayout(amounts: number[]): { height: number; streams: { from: number; to: number; h: number }[] } {
  const total = amounts.reduce((s, a) => s + a, 0);
  if (total <= 0) return { height: 0, streams: [] };
  const hs = amounts.map((a) => Math.max(1.5, (a / total) * BODY));
  const height = hs.reduce((s, h) => s + Math.max(h, MIN_SLOT), 0) + GAP * (hs.length - 1);
  let from = (height - hs.reduce((s, h) => s + h, 0)) / 2;
  let top = 0;
  const out = hs.map((h) => {
    const slot = Math.max(h, MIN_SLOT);
    const one = { from, to: top + (slot - h) / 2, h };
    from += h;
    top += slot + GAP;
    return one;
  });
  return { height, streams: out };
}

/** A stream's outline, from the left edge to `x`. */
export function streamPath({ from, to, h }: { from: number; to: number; h: number }, x: number): string {
  const n = (v: number) => Number(v.toFixed(2));
  const m = x / 2;
  return `M0 ${n(from)}C${m} ${n(from)} ${m} ${n(to)} ${x} ${n(to)}V${n(to + h)}C${m} ${n(to + h)} ${m} ${n(from + h)} 0 ${n(from + h)}Z`;
}
