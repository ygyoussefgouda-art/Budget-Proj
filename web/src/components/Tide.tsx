import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { TIDE_LINES, tideAt } from '../domain/tide';
import { t } from '../i18n';
import { reducedMotion, useAway } from '../motion';
import { useApp } from '../state';
import { useUncovered } from './covered';
import { HeroAmount } from './ui';
import { Waves } from './Waves';

/**
 * The owner's pick for the app's own feel: the theme colour is water, standing at the share of the month's income that
 * is left. Spending lowers it; the dashed mark is where an even pace would be today. (Add expense has a
 * thin strip of the same water, LeftStrip.tsx.)
 *
 * 5.7.0 (owner: "make these waves move"): the lines drift all the time, slowly. Each is its own layer moved only by CSS
 * `transform`, so the phone's graphics chip does the work; they stop off screen, behind an open sheet and with reduced motion.
 * Also 5.7.0 (owner's picks): Home waits for the sheet to close; only then does the water go down and the digits roll.
 * (An expense also fell in as a drop, with rings, until 6.1.1: the owner had it removed.)
 */
export function Tide({
  left: nowLeft,
  income: nowIncome,
  pace: nowPace,
  label: nowLabel,
  total: nowTotal = null,
  children,
}: {
  left: number;
  income: number;
  pace: number | null;
  label: string;
  /** 5.7.1 (owner): all the money in the accounts. Given, it is the big number; the budget left goes under it (Dashboard). */
  total?: number | null;
  children?: ReactNode;
}) {
  const { fmt } = useApp();
  const now = { left: nowLeft, income: nowIncome, pace: nowPace, label: nowLabel, total: nowTotal };
  const { left, income, pace, label, total } = useUncovered(now);
  const words = useRef<HTMLDivElement>(null);
  const [say, setSay] = useState(130);
  // The words wrap differently per language, amount and font size, so their real height decides where they go.
  useLayoutEffect(() => {
    const h = words.current?.offsetHeight;
    if (h && h !== say) setSay(h);
  });
  // Nothing glides on the first paint; the water sways only when the money really changes.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const last = useRef(left);
  const waves = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (last.current === left) return;
    last.current = left;
    if (reducedMotion()) return;
    // On top of the drift, so the lines never jump back to where they started.
    waves.current?.animate?.(
      [{ transform: 'translateX(0)' }, { transform: 'translateX(44px)', offset: 0.35 }, { transform: 'translateX(-20px)', offset: 0.7 }, { transform: 'translateX(0)' }],
      { duration: 1600, easing: 'ease-in-out' },
    );
  }, [left]);
  const sea = useRef<HTMLDivElement>(null);
  const away = useAway(sea);

  const g = tideAt({ left, income, pace, say });
  const over = (total ?? left) < 0;
  const amount = total === null ? fmt(Math.abs(left)) : fmt(Math.abs(total), total < 0 ? '−' : undefined);

  const digits = amount.replace(/\s.*$/, '').length;
  const size = Math.max(30, Math.min(62, 380 / digits));

  return (
    <div ref={sea} className={`tide-sea ${ready ? 'is-ready' : ''} ${away ? 'is-away' : ''}`} style={{ height: g.height }}>
      <div
        className="tide-water"
        role="img"
        aria-label={t('{pct}% of your income left', { pct: Math.round(g.share * 100) })}
        style={{ transform: `translateY(${g.y}px)` }}
      >
        <div ref={waves} className="tide-waves" aria-hidden="true">
          <Waves lines={TIDE_LINES} />
        </div>
      </div>
      {income > 0 && (
        <span className="tide-mark" style={{ top: g.top - 20 }}>
          <span>{t('Income')} <bdi>{fmt(income)}</bdi></span>
          <i style={{ top: 20 }} />
        </span>
      )}
      {g.mark && (
        <>
          <i className={`tide-pace ${g.mark.inWater ? 'in-water' : ''}`} style={{ top: g.mark.y }} />
          <span className={`tide-mark ${g.mark.labelInWater ? 'in-water' : ''}`} style={{ top: g.mark.labelY }}>{t('Even pace')}</span>
        </>
      )}
      <div ref={words} className={`tide-say ${g.inWater ? 'in-water' : ''}`} style={{ transform: `translateY(${g.sayY}px)` }}>
        <div className={`tide-n hero-value ${over ? 'is-over' : ''}`} style={{ ['--n' as string]: Math.round(size) }}>
          <HeroAmount roll text={amount} />
        </div>
        <div className="tide-label">{total === null ? label : t('Total money')}</div>
        {children}
      </div>
    </div>
  );
}
