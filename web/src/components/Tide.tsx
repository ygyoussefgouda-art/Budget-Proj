import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { tideAt } from '../domain/tide';
import { t } from '../i18n';
import { useApp } from '../state';
import { HeroAmount } from './ui';

/** One wave, twice as wide as it needs to be so it can sway without showing an edge. */
const WAVE = 'M0 14C60 0 110 0 170 12S290 26 350 13 470 0 530 12 620 22 640 16';
/** The tide lines: the edge itself, then fainter ones under it. */
const LINES = [
  { y: 0, width: 3.5, opacity: 1 },
  { y: 15, width: 2.4, opacity: 0.45 },
  { y: 33, width: 1.8, opacity: 0.3 },
  { y: 55, width: 1.3, opacity: 0.22 },
];

/**
 * The owner's pick for the app's own feel: the theme colour is water, standing at the share of the month's income that
 * is left. Spending lowers it; the dashed mark is where an even pace would be today. `small` is the short version on
 * top of Add expense, showing the month as it will be after the expense.
 */
export function Tide({
  left,
  shown = left,
  income,
  pace,
  label,
  small = false,
  children,
}: {
  left: number;
  /** The number on screen while it counts to `left`. */
  shown?: number;
  income: number;
  pace: number | null;
  label: string;
  small?: boolean;
  children?: ReactNode;
}) {
  const { fmt } = useApp();
  const words = useRef<HTMLDivElement>(null);
  const [say, setSay] = useState(small ? 62 : 130);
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
  const [sway, setSway] = useState(0);
  useEffect(() => {
    if (last.current === left) return;
    last.current = left;
    if (!small) setSway((n) => n + 1);
  }, [left, small]);

  const g = tideAt({ left, income, pace, say, small });
  const over = left < 0;
  const amount = fmt(Math.abs(shown));
  const digits = amount.replace(/\s.*$/, '').length;
  const size = small ? Math.min(36, 250 / digits) : Math.max(30, Math.min(62, 380 / digits));

  return (
    <div className={`tide-sea ${small ? 'is-small' : ''} ${ready ? 'is-ready' : ''}`} style={{ height: g.height }}>
      <div
        className="tide-water"
        role="img"
        aria-label={t('{pct}% of your income left', { pct: Math.round(g.share * 100) })}
        style={{ transform: `translateY(${g.y}px)` }}
      >
        <svg key={sway} className={`tide-edge ${sway ? 'is-swaying' : ''}`} viewBox="0 0 640 120" preserveAspectRatio="none" fill="none" aria-hidden="true">
          <path className="tide-air" d={`${WAVE}V-6H0z`} />
          {LINES.map((l) => (
            <path key={l.y} className="tide-line" d={WAVE} transform={`translate(0 ${l.y})`} strokeWidth={l.width} opacity={l.opacity} />
          ))}
        </svg>
      </div>
      {!small && income > 0 && (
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
        <div className={`tide-n ${small ? '' : 'hero-value'} ${over ? 'is-over' : ''}`} style={{ ['--n' as string]: Math.round(size) }}>
          <HeroAmount text={amount} />
        </div>
        <div className="tide-label">{label}</div>
        {children}
      </div>
    </div>
  );
}
