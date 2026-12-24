/**
 * The tide: where the water, the words and the even-pace mark sit in the picture of the money left (components/Tide.tsx).
 * Pure pixels, so the awkward months (full, nearly out, over, the first and last day) can be tested without a screen.
 */
export interface TideInput {
  /** Money left and the income it came from, in minor units. */
  left: number;
  income: number;
  /** Share of the month still to come after today, 0..1; null when the mark doesn't apply (another month). */
  pace: number | null;
  /** Measured height of the words. */
  say: number;
  /** The short version at the top of Add expense. */
  small: boolean;
}

/** Room for the wave itself under its highest point, and the height of a mark's label. */
const WAVE = 28;
const LABEL = 20;

export function tideAt({ left, income, pace, say, small }: TideInput) {
  /** Where a full month's water stands; on Home that is just under the header. */
  const top = small ? 14 : 86;
  const minSay = small ? 12 : 68;
  // Tall enough that the words always fit wholly in the water or wholly above it, never across the wave.
  const height = Math.max(small ? 168 : 400, 2 * say + minSay + 66);
  const share = income > 0 ? Math.max(0, Math.min(1, left / income)) : 0;
  const y = share > 0 ? Math.round(top + (1 - share) * (height - top)) : height + 40;
  const inWater = height - y >= say + 52;
  const sayY = inWater ? y + 40 : Math.max(minSay, Math.min(height - say - 16, y - say - 14));

  let mark: { y: number; labelY: number; inWater: boolean; labelInWater: boolean } | null = null;
  if (pace !== null) {
    const at = Math.min(height - 2, Math.round(top + (1 - Math.max(0, Math.min(1, pace))) * (height - top)));
    // Above its line, or under it on the first days, when the income mark is right there.
    let labelY = at < top + LABEL + 6 ? at + 3 : at - LABEL;
    // Never across the wave: slide it into the water, or above it when the water is too low.
    if (labelY + LABEL > y && labelY < y + WAVE) labelY = y + WAVE + LABEL <= height ? y + WAVE : y - LABEL - 2;
    mark = { y: at, labelY, inWater: at > y + WAVE / 2, labelInWater: labelY >= y + WAVE / 2 };
  }
  return { height, top, share, y, inWater, sayY, mark };
}
