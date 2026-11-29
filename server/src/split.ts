/**
 * 3.0.0 groups: how a shared expense is divided (same rules as web/src/domain/groups.ts).
 * Everything is in minor units; leftover units from rounding go to the first people in the list, so the
 * shares always add up to the amount exactly.
 */
import { HttpError } from './http.js';

export type SplitMode = 'equal' | 'shares' | 'exact';
export interface SplitPart { memberId: number; weight?: number; share?: number }

export function splitAmount(amount: number, mode: SplitMode, parts: SplitPart[]): { memberId: number; share: number; weight: number | null }[] {
  if (parts.length === 0) throw new HttpError(400, 'Pick at least one person to split with.');
  if (new Set(parts.map((p) => p.memberId)).size !== parts.length) throw new HttpError(400, 'Each person can be in the split once.');
  if (mode === 'exact') {
    const shares = parts.map((p) => p.share ?? 0);
    const sum = shares.reduce((s, x) => s + x, 0);
    if (sum !== amount) throw new HttpError(400, 'The amounts must add up to the total.', 'split_sum');
    return parts.map((p, i) => ({ memberId: p.memberId, share: shares[i], weight: null }));
  }
  const weights = parts.map((p) => (mode === 'shares' ? (p.weight ?? 0) : 1));
  if (weights.some((w) => !Number.isInteger(w) || w < 1)) throw new HttpError(400, 'Each person needs at least 1 share.');
  const total = weights.reduce((s, w) => s + w, 0);
  const exact = weights.map((w) => (amount * w) / total);
  const shares = exact.map(Math.floor);
  let left = amount - shares.reduce((s, x) => s + x, 0);
  // Largest remainder first; ties go to whoever is earlier in the list.
  const order = exact.map((x, i) => ({ i, r: x - Math.floor(x) })).sort((a, b) => b.r - a.r || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    shares[i] += 1;
    left -= 1;
  }
  return parts.map((p, i) => ({ memberId: p.memberId, share: shares[i], weight: mode === 'shares' ? weights[i] : null }));
}
