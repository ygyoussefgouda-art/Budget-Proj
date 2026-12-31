import { describe, expect, it } from 'vitest';
import { SMALL_LINES, TIDE_LINES, tideAt, WAVE_WIDTH, waveDepth, waveY } from './tide';

const LABEL = 20;

describe('the tide', () => {
  it('stands at the share of the income that is left', () => {
    const full = tideAt({ left: 8000, income: 8000, pace: null, say: 130, small: false });
    const half = tideAt({ left: 4000, income: 8000, pace: null, say: 130, small: false });
    expect(full.y).toBe(full.top);
    expect(half.y).toBe(Math.round(half.top + (half.height - half.top) / 2));
  });

  it('is empty when nothing is left, over budget, or with no income', () => {
    for (const [left, income] of [[0, 8000], [-430, 8000], [-500, 0]]) {
      const g = tideAt({ left, income, pace: 0.5, say: 130, small: false });
      expect(g.share).toBe(0);
      expect(g.y).toBeGreaterThan(g.height);
      expect(g.inWater).toBe(false);
    }
  });

  it('never fills past the top when more than the income is left', () => {
    const g = tideAt({ left: 9000, income: 8000, pace: null, say: 130, small: false });
    expect(g.y).toBe(g.top);
  });

  it('keeps the words and the pace label inside the picture and off the wave, at every level', () => {
    for (const small of [false, true]) {
      for (const say of small ? [50, 62, 90] : [66, 110, 130, 170, 220]) {
        for (let left = 0; left <= 100; left++) {
          for (const pace of [null, 0, 0.03, 0.5, 0.97, 1]) {
            const g = tideAt({ left, income: 100, pace, say, small });
            expect(g.sayY).toBeGreaterThanOrEqual(small ? 12 : 64);
            expect(g.sayY + say).toBeLessThanOrEqual(g.height);
            if (g.inWater) expect(g.sayY).toBeGreaterThanOrEqual(g.y + waveDepth(small));
            else expect(g.sayY + say).toBeLessThanOrEqual(g.y);
            if (g.mark) {
              const { labelY } = g.mark;
              expect(labelY + LABEL <= g.y || labelY >= g.y + waveDepth(small)).toBe(true);
              expect(labelY + LABEL).toBeLessThanOrEqual(g.height + 3);
    expect(labelY + LABEL <= g.mark.y + 1 || labelY >= g.mark.y).toBe(true); // 6.1.8: its own line doesn't cross it out
            }
          }
        }
      }
    }
  });
});

describe('the moving lines', () => {
  it('repeat every swell, so the loop has no seam', () => {
    for (const l of [...TIDE_LINES, ...SMALL_LINES]) {
      for (let x = 0; x <= l.swell; x += 7) expect(waveY(x + l.swell, l.height, l.swell)).toBeCloseTo(waveY(x, l.height, l.swell), 6);
      // Still covers the widest screen after sliding a whole swell and swaying
      expect(WAVE_WIDTH - l.swell).toBeGreaterThanOrEqual(560 + 2 * 60);
    }
  });

  it('never cross, wherever each one has drifted and risen to, and stay off the words', () => {
    for (const small of [false, true]) {
      const reach = (small ? SMALL_LINES : TIDE_LINES).map((l) => {
        const ys = Array.from({ length: l.swell }, (_, x) => l.y + waveY(x, l.height, l.swell));
        return [Math.min(...ys) - l.width / 2 - l.bob, Math.max(...ys) + l.width / 2 + l.bob];
      });
      for (let i = 1; i < reach.length; i++) expect(reach[i][0]).toBeGreaterThan(reach[i - 1][1]);
      expect(reach[0][0]).toBeGreaterThan(0);
      // The lowest stays inside what tideAt keeps clear
      expect(reach[reach.length - 1][1]).toBeLessThanOrEqual(waveDepth(small));
    }
  });

  it('each move on their own: no two share a speed, and one goes the other way', () => {
    for (const lines of [TIDE_LINES, SMALL_LINES]) {
      expect(new Set(lines.map((l) => l.swell / l.seconds)).size).toBe(lines.length);
      expect(lines.filter((l) => l.back)).toHaveLength(1);
    }
  });
});

it('5.7.1: with no income and nothing spent there is no water and no empty space above the words', () => {
  const g = tideAt({ left: 0, income: 0, pace: null, say: 90, small: false });
  expect(g.height).toBeLessThan(200);
  expect(g.y).toBeGreaterThan(g.height);
  expect(g.sayY + 90).toBeLessThan(g.height);
});
