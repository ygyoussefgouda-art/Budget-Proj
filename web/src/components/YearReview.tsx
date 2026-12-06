import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../api';
import { bestAndToughest, monthLeft, yearCards, type YearCard, type YearReviewData } from '../domain/yearReview';
import { isRtl, locale, t } from '../i18n';
import { wholeUnits } from '../domain/money';
import { monthLabel, shortDate, thisMonth, useApp } from '../state';
import { useLayer } from './Overlays';

/**
 * 4.0.0 Year in review (owner: tap-through cards). Full screen, one card at a time with a segmented bar on top.
 * Tap the far side or Next to go on, the near side or Back to go back, swipe either way; Escape, X or Android's
 * back button closes. Direction mirrors in Arabic. Cards with nothing to say are skipped.
 */
export const yearReviewKey = (y: number) => ['year-review', y];
export const fetchYearReview = (y: number) => api<YearReviewData>(`/reports/year-review?y=${y}`);

export function YearReview({ year, onClose }: { year: number; onClose: () => void }) {
  const { startDay } = useApp();
  const current = thisMonth(startDay); // the month in progress isn't compared as best / toughest
  const q = useQuery({ queryKey: yearReviewKey(year), queryFn: () => fetchYearReview(year), staleTime: 5 * 60_000 });
  const ref = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  useLayer(ref, true, onClose);
  useEffect(() => {
    document.body.classList.add('no-scroll');
    return () => document.body.classList.remove('no-scroll');
  }, []);

  const cards = q.data ? yearCards(q.data, current) : [];
  const last = cards.length - 1;
  const next = () => (i >= last ? onClose() : setI(i + 1));
  const back = () => setI(Math.max(0, i - 1));

  // A tap on the stage: the far side (right in English, left in Arabic) goes on, the near third goes back.
  // A horizontal swipe does the same (towards the reading direction's start = next).
  const start = useRef<{ x: number; y: number } | null>(null);
  const onDown = (e: RPointerEvent) => {
    start.current = { x: e.clientX, y: e.clientY };
  };
  const onUp = (e: RPointerEvent) => {
    const s = start.current;
    start.current = null;
    if (!s || (e.target as HTMLElement).closest('button, a')) return;
    const dx = e.clientX - s.x;
    const rtl = isRtl();
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - s.y)) {
      const forward = rtl ? dx > 0 : dx < 0;
      return forward ? next() : back();
    }
    const box = e.currentTarget.getBoundingClientRect();
    const frac = (e.clientX - box.left) / box.width;
    const nearSide = rtl ? frac > 2 / 3 : frac < 1 / 3;
    if (nearSide) back();
    else next();
  };

  const card = cards[i];
  return createPortal(
    <div ref={ref} className="yr" role="dialog" aria-modal="true" aria-label={t('Your {year} in review', { year })} tabIndex={-1}>
      <div className="yr-top">
        <div className="yr-progress" aria-hidden="true">
          {cards.map((c, n) => (
            <span key={c} className={n <= i ? 'on' : ''} />
          ))}
        </div>
        <button type="button" className="icon-btn yr-close" aria-label={t('Close')} onClick={onClose}>
          <X size={22} />
        </button>
      </div>
      <div className="yr-stage" onPointerDown={onDown} onPointerUp={onUp}>
        {q.isError ? (
          <div className="yr-card">
            <p className="yr-lead">{t('Could not load your year. Check your connection and try again.')}</p>
          </div>
        ) : !q.data || !card ? (
          <div className="yr-card" aria-busy="true">
            <p className="yr-kicker">{year}</p>
          </div>
        ) : (
          <div key={card} className="yr-card" aria-live="polite">
            <CardBody card={card} r={q.data} current={current} />
          </div>
        )}
      </div>
      <div className="yr-nav">
        <button type="button" className="btn ghost" onClick={back} disabled={i === 0} style={{ visibility: i === 0 ? 'hidden' : undefined }}>
          {t('Back')}
        </button>
        <span className="tiny mute" aria-hidden="true">
          {cards.length ? `${i + 1} / ${cards.length}` : ''}
        </span>
        <button type="button" className="btn primary" onClick={next} data-autofocus disabled={!q.data && !q.isError}>
          {q.isError || i >= last ? t('Done') : t('Next')}
        </button>
      </div>
    </div>,
    document.body,
  );
}

const weekdayName = (dow: number) => new Date(2026, 0, 4 + dow).toLocaleDateString(locale(), { weekday: 'long' }); // 4 Jan 2026 is a Sunday

function CardBody({ card, r, current }: { card: YearCard; r: YearReviewData; current: string }) {
  const { fmt } = useApp();
  switch (card) {
    case 'intro':
      return (
        <>
          <p className="yr-kicker">{t('Your year in Masrofy')}</p>
          <p className="yr-year">{r.year}</p>
          <p className="yr-lead">
            {r.expenseCount === 1 ? t('1 expense') : t('{n} expenses', { n: r.expenseCount })}
            {' · '}
            {r.trackedMonths === 1 ? t('1 month tracked') : t('{n} months tracked', { n: r.trackedMonths })}
          </p>
          <p className="small mute">{t('Tap to see how it went.')}</p>
        </>
      );
    case 'spent': {
      const avg = r.trackedMonths > 0 ? wholeUnits(Math.round(r.totals.spent / r.trackedMonths)) : 0;
      return (
        <>
          <p className="yr-kicker">{t('You spent')}</p>
          <p className="yr-figure">{fmt(r.totals.spent)}</p>
          {avg > 0 && <p className="yr-lead">{t('About {amount} a month', { amount: fmt(avg) })}</p>}
          {r.totals.income > 0 && <p className="small mute">{t('{amount} came in over the year.', { amount: fmt(r.totals.income) })}</p>}
        </>
      );
    }
    case 'categories': {
      const top = r.topCategories[0]?.amount || 1;
      return (
        <>
          <p className="yr-kicker">{t('Where it went')}</p>
          <ol className="yr-bars">
            {r.topCategories.map((c, n) => (
              <li key={c.categoryId}>
                <div className="yr-bar-label">
                  <span>{c.name}</span>
                  <span className="yr-num">{fmt(c.amount)}</span>
                </div>
                <div className="yr-bar-track">
                  <span className={n === 0 ? 'lead' : ''} style={{ ['--w' as string]: `${Math.max(4, (c.amount / top) * 100)}%`, animationDelay: `${n * 60}ms` }} />
                </div>
              </li>
            ))}
          </ol>
          {r.totals.spent > 0 && (
            <p className="small mute">
              {t('{name} took {pct}% of your spending.', { name: r.topCategories[0].name, pct: Math.round((r.topCategories[0].amount / r.totals.spent) * 100) })}
            </p>
          )}
        </>
      );
    }
    case 'months': {
      const bt = bestAndToughest(r.months, current)!;
      const line = (left: number) => (left >= 0 ? t('{amount} left', { amount: fmt(left) }) : t('{amount} over', { amount: fmt(-left) }));
      return (
        <>
          <p className="yr-kicker">{t('Your months')}</p>
          <div className="yr-pair">
            <div>
              <p className="small mute">{t('Best month')}</p>
              <p className="yr-month">{monthLabel(bt.best.month)}</p>
              <p className="yr-num">{line(monthLeft(bt.best))}</p>
            </div>
            <div>
              <p className="small mute">{t('Toughest month')}</p>
              <p className="yr-month">{monthLabel(bt.toughest.month)}</p>
              <p className={`yr-num ${monthLeft(bt.toughest) < 0 ? 'is-over' : ''}`}>{line(monthLeft(bt.toughest))}</p>
            </div>
          </div>
          <p className="small mute">{t('Left = what came in, minus spending, savings and repayments.')}</p>
        </>
      );
    }
    case 'saved':
      return (
        <>
          <p className="yr-kicker">{r.totals.saved > 0 ? t('You put aside') : t('Goals reached')}</p>
          {r.totals.saved > 0 && <p className="yr-figure">{fmt(r.totals.saved)}</p>}
          {r.goalsReached.length > 0 && (
            <ul className="yr-goals">
              {r.goalsReached.map((g) => (
                <li key={g.id}>
                  <strong>{g.name}</strong>
                  <span className="small mute">{t('{amount} reached on {date}', { amount: fmt(g.target), date: shortDate(g.date) })}</span>
                </li>
              ))}
            </ul>
          )}
          {r.goalsReached.length === 0 && <p className="yr-lead">{t('in your savings goals')}</p>}
        </>
      );
    case 'biggest': {
      const b = r.biggestExpense!;
      return (
        <>
          <p className="yr-kicker">{t('Biggest single expense')}</p>
          <p className="yr-figure">{fmt(b.amount)}</p>
          <p className="yr-lead">
            {b.description || b.category}
            {b.description ? ` · ${b.category}` : ''}
          </p>
          <p className="small mute">{shortDate(b.date)}</p>
          {r.busiestWeekday && (
            <p className="yr-aside">{t('You spent the most on {day}s: {amount} over the year.', { day: weekdayName(r.busiestWeekday.dow), amount: fmt(r.busiestWeekday.total) })}</p>
          )}
        </>
      );
    }
    case 'outro':
      return (
        <>
          <p className="yr-kicker">{t('That was {year}', { year: r.year })}</p>
          <p className="yr-year">{r.year + 1}</p>
          <p className="yr-lead">{t('A new year, a fresh budget. Keep logging and next January has a story to tell.')}</p>
        </>
      );
  }
}
