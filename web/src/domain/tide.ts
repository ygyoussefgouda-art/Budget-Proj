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
  // No income and nothing spent yet: there is no water to show, so only the words, without the empty sky (5.7.1).
  if (!small && income <= 0 && left === 0) {
    return { height: say + 92, top: 0, share: 0, y: say + 132, inWater: false, sayY: 72, mark: null };
  }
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
    if (labelY + LABEL > y && labelY < y + WAVE) labelY = y + WAVE + LABEL <= height && (at <= y + WAVE || at >= y + WAVE + LABEL) ? y + WAVE : y - LABEL - 2; // 6.1.8: never with its own line through it
    mark = { y: at, labelY, inWater: at > y + WAVE / 2, labelInWater: labelY >= y + WAVE / 2 };
  }
  return { height, top, share, y, inWater, sayY, mark };
}

/** One swell, in pixels. The wave repeats exactly every swell, so sliding it by one swell forever shows no seam. */
export const SWELL = 420;
/** Drawn three swells long: wide enough for the widest screen (560px), plus the swell it slides by. */
export const WAVE_WIDTH = SWELL * 3;
/** Middle of the wave in its own picture. */
const MIDDLE = 14;

/**
 * The tide lines: the water's edge, then fainter ones under it. Each drifts at its own pace (seconds per swell), the
 * deeper the slower. The deeper ones are also flatter, so wherever each one is, no line ever crosses another.
 */
export const TIDE_LINES = [
  { y: 0, height: 9, seconds: 16, width: 3.5, opacity: 1 },
  { y: 17, height: 6, seconds: 23, width: 2.4, opacity: 0.45 },
  { y: 35, height: 5, seconds: 31, width: 1.8, opacity: 0.3 },
  { y: 56, height: 4, seconds: 41, width: 1.3, opacity: 0.22 },
];

/** The wave's height at x: a long swell with a smaller one on it, so it doesn't look like a ruler's curve. */
export const waveY = (x: number, height: number) => {
  const a = (x / SWELL) * 2 * Math.PI;
  return MIDDLE + (height / 1.4) * (Math.sin(a) + 0.4 * Math.sin(2 * a + 1.1));
};

/** The wave as an SVG path, smooth through its points. */
export function wavePath(height: number) {
  const step = SWELL / 14;
  const at = (x: number) => `${x} ${waveY(x, height).toFixed(2)}`;
  let d = `M${at(0)}`;
  for (let x = step; x < WAVE_WIDTH; x += step) d += `Q${at(x)} ${x + step / 2} ${((waveY(x, height) + waveY(x + step, height)) / 2).toFixed(2)}`;
  return `${d}L${at(WAVE_WIDTH)}`;
}
