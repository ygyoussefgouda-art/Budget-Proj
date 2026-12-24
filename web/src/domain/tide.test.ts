import { describe, expect, it } from 'vitest';
import { tideAt } from './tide';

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
            if (g.inWater) expect(g.sayY).toBeGreaterThanOrEqual(g.y + 40);
            else expect(g.sayY + say).toBeLessThanOrEqual(g.y);
            if (g.mark) {
              const { labelY } = g.mark;
              expect(labelY + LABEL <= g.y || labelY >= g.y + 28).toBe(true);
              expect(labelY + LABEL).toBeLessThanOrEqual(g.height + 3);
            }
          }
        }
      }
    }
  });
});
