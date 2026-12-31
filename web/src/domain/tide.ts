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

/** Everything the lines can reach under the water's level (the short version's are smaller), and a mark label's height. */
export const waveDepth = (small: boolean) => (small ? 46 : 71);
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
  const wave = waveDepth(small);
  const height = Math.max(small ? 168 : 400, 2 * say + minSay + 26 + wave);
  const share = income > 0 ? Math.max(0, Math.min(1, left / income)) : 0;
  const y = share > 0 ? Math.round(top + (1 - share) * (height - top)) : height + 40;
  const inWater = height - y >= say + wave + 12;
  const sayY = inWater ? y + wave : Math.max(minSay, Math.min(height - say - 16, y - say - 14));

  let mark: { y: number; labelY: number; inWater: boolean; labelInWater: boolean } | null = null;
  if (pace !== null) {
    const at = Math.min(height - 2, Math.round(top + (1 - Math.max(0, Math.min(1, pace))) * (height - top)));
    // Above its line, or under it on the first days, when the income mark is right there.
    let labelY = at < top + LABEL + 6 ? at + 3 : at - LABEL;
    // Never across the wave: under the lowest line (or under its own, just below that), or above when the water is too low.
    if (labelY + LABEL > y && labelY < y + wave) {
      const under = at <= y + wave ? y + wave : at + 3; // 6.1.8: never with its own line through it
      labelY = under + LABEL <= height ? under : y - LABEL - 2;
    }
    mark = { y: at, labelY, inWater: at > y + 14, labelInWater: labelY > y };
  }
  return { height, top, share, y, inWater, sayY, mark };
}

/** One swell, in pixels. */
export const SWELL = 420;
/** The drawn length: the widest screen (560px), the sway on both sides, and the longest swell it slides by. */
export const WAVE_WIDTH = SWELL * 3;
/** Middle of the wave in its own picture. */
const MIDDLE = 14;

export interface WaveLine {
  /** How far under the water's edge, and how high it swings. */
  y: number;
  height: number;
  /** Its own length in pixels (it repeats exactly every swell, so the loop has no seam) and where in it it starts. */
  swell: number;
  shift: number;
  /** Seconds per swell, and whether it drifts the other way. */
  seconds: number;
  back?: boolean;
  /** Its own slow rise and fall: pixels up and down, and seconds each way. */
  bob: number;
  bobSeconds: number;
  width: number;
  opacity: number;
}

/**
 * 6.1.9 (owner: "deep water but every line moves on its own"): the water's edge and two deeper lines, each with its own
 * speed, direction, length and rise. They are far enough apart that no line can ever cross another, wherever each one is.
 */
export const TIDE_LINES: WaveLine[] = [
  { y: 0, height: 9, swell: 420, shift: 0, seconds: 15, bob: 2.4, bobSeconds: 7, width: 2.8, opacity: 1 },
  { y: 24, height: 7, swell: 560, shift: 190, seconds: 29, back: true, bob: 2.4, bobSeconds: 11, width: 2.2, opacity: 0.75 },
  { y: 47, height: 6.5, swell: 420, shift: 270, seconds: 26, bob: 2.4, bobSeconds: 9, width: 1.8, opacity: 0.55 },
];
/** The same in small, for the tanks and the top of Add expense. No rise and fall: too small to see, and there can be many. */
export const SMALL_LINES: WaveLine[] = [
  { y: 0, height: 5, swell: 420, shift: 0, seconds: 14, bob: 0, bobSeconds: 0, width: 2.5, opacity: 1 },
  { y: 13, height: 4, swell: 560, shift: 190, seconds: 27, back: true, bob: 0, bobSeconds: 0, width: 1.8, opacity: 0.7 },
  { y: 26, height: 3.5, swell: 420, shift: 270, seconds: 23, bob: 0, bobSeconds: 0, width: 1.5, opacity: 0.5 },
];

/** The wave's height at x: a long swell with a smaller one on it, so it doesn't look like a ruler's curve. */
export const waveY = (x: number, height: number, swell = SWELL) => {
  const a = (x / swell) * 2 * Math.PI;
  return MIDDLE + (height / 1.4) * (Math.sin(a) + 0.4 * Math.sin(2 * a + 1.1));
};

/** The wave as an SVG path, smooth through its points. */
export function wavePath(height: number, swell = SWELL, shift = 0) {
  const step = SWELL / 14;
  const y = (x: number) => waveY(x + shift, height, swell);
  const at = (x: number) => `${x} ${y(x).toFixed(2)}`;
  let d = `M${at(0)}`;
  for (let x = step; x < WAVE_WIDTH; x += step) d += `Q${at(x)} ${x + step / 2} ${((y(x) + y(x + step)) / 2).toFixed(2)}`;
  return `${d}L${at(WAVE_WIDTH)}`;
}
