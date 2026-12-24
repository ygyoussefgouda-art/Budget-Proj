import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { TIDE_LINES, tideAt, WAVE_WIDTH, wavePath } from '../domain/tide';
import { t } from '../i18n';
import { justSpent, reducedMotion, useAway } from '../motion';
import { useApp } from '../state';
import { useUncovered } from './covered';
import { HeroAmount } from './ui';

const LINES = TIDE_LINES.map((l) => ({ ...l, d: wavePath(l.height) }));

/**
 * The owner's pick for the app's own feel: the theme colour is water, standing at the share of the month's income that
 * is left. Spending lowers it; the dashed mark is where an even pace would be today. `small` is the short version on
 * top of Add expense, showing the month as it will be after the expense.
 *
 * 5.7.0 (owner: "make these waves move"): the lines drift all the time, slowly. Each is its own layer moved only by CSS
 * `transform`, so the phone's graphics chip does the work; they stop off screen, behind an open sheet and with reduced motion.
 * Also 5.7.0 (owner's picks): Home waits for the sheet to close; an expense then falls in as a drop, and only when it
 * lands do the rings spread, the water go down and the digits roll.
 */
const FALL = { delay: 160, ms: 560, hit: 480 };
export function Tide({
  left: nowLeft,
  income: nowIncome,
  pace: nowPace,
  label: nowLabel,
  small = false,
  total: nowTotal = null,
  children,
}: {
  left: number;
  income: number;
  pace: number | null;
  label: string;
  small?: boolean;
  /** 5.7.1 (owner): all the money in the accounts. Given, it is the big number and the budget left goes on the line under it. */
  total?: number | null;
  children?: ReactNode;
}) {
  const { fmt } = useApp();
  const now = { left: nowLeft, income: nowIncome, pace: nowPace, label: nowLabel, total: nowTotal };
  const next = useUncovered(now);
  const [view, setView] = useState(now);
  const [drop, setDrop] = useState<number | null>(null);
  const [splash, setSplash] = useState(0);
  const latest = useRef(next);
  latest.current = next;
  if (!small && drop === null && (view.left !== next.left || view.income !== next.income || view.pace !== next.pace || view.label !== next.label || view.total !== next.total)) {
    const amount = view.left - next.left;
    if (view.left > 0 && view.income === next.income && justSpent(amount) && !reducedMotion()) setDrop(amount);
    else setView(next);
  }
  const { left, income, pace, label, total } = small ? now : view;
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
  const waves = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (last.current === left) return;
    last.current = left;
    if (small || reducedMotion()) return;
    // On top of the drift, so the lines never jump back to where they started.
    waves.current?.animate?.(
      [{ transform: 'translateX(0)' }, { transform: 'translateX(44px)', offset: 0.35 }, { transform: 'translateX(-20px)', offset: 0.7 }, { transform: 'translateX(0)' }],
      { duration: 1600, easing: 'ease-in-out' },
    );
  }, [left, small]);
  const sea = useRef<HTMLDivElement>(null);
  const away = useAway(sea);

  const g = tideAt({ left, income, pace, say, small });
  const over = (total ?? left) < 0;
  const amount = total === null ? fmt(Math.abs(left)) : fmt(Math.abs(total), total < 0 ? '−' : undefined);

  const falling = useRef<HTMLSpanElement>(null);
  const surface = useRef(0);
  surface.current = g.y;
  useEffect(() => {
    if (drop === null) return;
    const y = surface.current;
    falling.current?.animate?.(
      [
        { transform: 'translateY(0)', opacity: 1 },
        { transform: `translateY(${y + 34}px)`, opacity: 1, offset: 0.85 },
        { transform: `translateY(${y + 62}px) scale(.7)`, opacity: 0 },
      ],
      { duration: FALL.ms, delay: FALL.delay, easing: 'cubic-bezier(.5, 0, .9, .6)', fill: 'both' },
    );
    const hit = setTimeout(() => {
      setView(latest.current);
      setSplash((n) => n + 1);
    }, FALL.delay + FALL.hit);
    const gone = setTimeout(() => setDrop(null), FALL.delay + FALL.ms);
    return () => {
      clearTimeout(hit);
      clearTimeout(gone);
    };
  }, [drop]);
  const digits = amount.replace(/\s.*$/, '').length;
  const size = small ? Math.min(36, 250 / digits) : Math.max(30, Math.min(62, 380 / digits));

  return (
    <div ref={sea} className={`tide-sea ${small ? 'is-small' : ''} ${ready ? 'is-ready' : ''} ${away ? 'is-away' : ''}`} style={{ height: g.height }}>
      <div
        className="tide-water"
        role="img"
        aria-label={t('{pct}% of your income left', { pct: Math.round(g.share * 100) })}
        style={{ transform: `translateY(${g.y}px)` }}
      >
        <div ref={waves} className="tide-waves" aria-hidden="true">
          {LINES.map((l, i) => (
            <svg key={l.y} className="tide-drift" width={WAVE_WIDTH} height={28} fill="none" style={{ top: l.y, opacity: l.opacity, animationDuration: `${l.seconds}s`, animationDelay: `${-i * 7}s` }}>
              {i === 0 && <path className="tide-air" d={`${l.d}V-6H0z`} />}
              <path className="tide-line" d={l.d} strokeWidth={l.width} />
            </svg>
          ))}
        </div>
        {splash > 0 && (
          <span key={splash} className="tide-rings" aria-hidden="true">
            <i />
            <i />
          </span>
        )}
      </div>
      {drop !== null && (
        <span ref={falling} className="tide-drop" aria-hidden="true">
          <bdi>{fmt(drop, '−')}</bdi>
        </span>
      )}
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
          <HeroAmount roll={!small} text={amount} />
        </div>
        <div className="tide-label">{total === null ? label : t('Total money')}</div>
        {total !== null && (income > 0 || left !== 0) && (
          <div className="tide-left">
            {left < 0 ? t('Over your budget this month: {amount}', { amount: fmt(-left) }) : t('Your budget left: {amount}', { amount: fmt(left) })}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
