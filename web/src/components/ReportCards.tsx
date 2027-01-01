import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { api } from '../api';
import { changePct, periodRange } from '../domain/calc';
import { ltr, wholeUnits } from '../domain/money';
import { locale, t } from '../i18n';
import { monthLabel, shiftMonth, thisMonth, useApp } from '../state';
import { Bars } from './charts';
import { COLORS, Empty, SectionTitle } from './ui';

interface CompareRow { categoryId: number; name: string; current: number; previous: number }
interface Compare { month: string; previous: string; categories: CompareRow[]; total: { current: number; previous: number } }

/** "+20%", "−15%", "0%", or "new" when there was nothing before. Shown left-to-right in Arabic too. */
export function changeText(current: number, previous: number): string {
  const pct = changePct(current, previous);
  if (pct === null) return t('new');
  return pct === 0 ? '0%' : ltr(`${pct > 0 ? '+' : '−'}${Math.abs(pct)}%`);
}

/**
 * 2.5.0 polish: red means "over budget" everywhere else, so a change only gets colour when it is good news.
 * Spending less: lime. Spending more: plain secondary text. Nothing before ("new"): muted.
 * 4.2.1: a theme can calm the good-news colour with --change-good (no theme uses it since Aubergine Ink left in 5.4.0).
 */
const changeColor = (current: number, previous: number) =>
  previous === 0 && current > 0 ? 'var(--mute)' : current > previous ? 'var(--text2)' : current < previous ? `var(--change-good, ${COLORS.accent})` : 'var(--mute)';

function Change({ current, previous }: { current: number; previous: number }) {
  return (
    <span className="change" dir="ltr" style={{ color: changeColor(current, previous) }}>
      {changeText(current, previous)}
    </span>
  );
}

/** Spending per category: the picked month against the one before, the biggest changes first. */
export function MonthCompare() {
  const { fmt, month } = useApp();
  const q = useQuery({
    queryKey: ['reports-compare', month],
    queryFn: () => api<Compare>(`/reports/compare?month=${month}`),
    placeholderData: (p) => p,
  });
  const d = q.data;
  const rows = (d?.categories ?? [])
    .filter((c) => c.current > 0 || c.previous > 0)
    .sort((a, b) => Math.abs(b.current - b.previous) - Math.abs(a.current - a.previous) || b.current - a.current);
  const prevName = monthLabel(d?.previous ?? shiftMonth(month, -1));
  if (d && rows.length === 0) return null; // the river already says there is nothing here

  const row = (key: string | number, name: ReactNode, c: { current: number; previous: number }, total = false) => (
    <div key={key} className={`compare-row ${total ? 'is-total' : ''}`}>
      <span className="grow">
        <span className="txn-title">{name}</span>
        <span className="tiny mute block">{c.previous > 0 ? t('{amount} in {month}', { amount: fmt(c.previous), month: prevName }) : t('Nothing in {month}', { month: prevName })}</span>
      </span>
      <span className="compare-now">
        <strong>{fmt(c.current)}</strong>
        <Change current={c.current} previous={c.previous} />
      </span>
    </div>
  );

  return (
    <section className="compare-card">
      <SectionTitle>{t('Compared with {month}', { month: prevName })}</SectionTitle>
      {q.isError && <p className="form-error">{(q.error as Error).message}</p>}
      {d && row('total', t('Total spent'), d.total, true)}
      {d && rows.map((c) => row(c.categoryId, <bdi>{c.name}</bdi>, c))}
    </section>
  );
}

type Range = 'month' | 'quarter' | 'year';
/** Saturday first, like the Egyptian week. JS day numbers: 0 = Sunday … 6 = Saturday. */
const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5];
/** Short weekday name; 3 Jan 2026 is a Saturday. */
const weekdayName = (dow: number, style: 'short' | 'long') =>
  new Date(2026, 0, 3 + WEEK_ORDER.indexOf(dow)).toLocaleDateString(locale(), { weekday: style });

interface Weekdays { from: string; to: string; days: { dow: number; total: number; days: number; /** how many different dates had spending (6.1.10) */ spendDays?: number; average: number }[] }

/** Date range picked with chips: this budget month, the last 3, or the year shown in Reports. */
function useRange(year: number) {
  const { startDay } = useApp();
  const [range, setRange] = useState<Range>('month');
  const cur = thisMonth(startDay);
  const dates =
    range === 'month'
      ? { from: periodRange(cur, startDay).from, to: periodRange(cur, startDay).last }
      : range === 'quarter'
        ? { from: periodRange(shiftMonth(cur, -2), startDay).from, to: periodRange(cur, startDay).last }
        : { from: `${year}-01-01`, to: `${year}-12-31` };
  const chips = (
    <div className="chips">
      {(
        [
          ['month', t('This month')],
          ['quarter', t('Last 3 months')],
          ['year', String(year)],
        ] as [Range, string][]
      ).map(([v, label]) => (
        <button key={v} type="button" className={`chip ${range === v ? 'on' : ''}`} aria-pressed={range === v} onClick={() => setRange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
  return { ...dates, chips };
}

/** Average spending per weekday (Sat–Fri) for this month, the last 3 months, or the year shown in Reports. */
export function WeekdaySpending({ year }: { year: number }) {
  const { fmt } = useApp();
  const { from, to, chips } = useRange(year);
  const q = useQuery({
    queryKey: ['reports-weekdays', from, to],
    queryFn: () => api<Weekdays>(`/reports/weekdays?from=${from}&to=${to}`),
    placeholderData: (p) => p,
  });
  const byDow = new Map((q.data?.days ?? []).map((x) => [x.dow, x]));
  const values = WEEK_ORDER.map((d) => byDow.get(d)?.average ?? 0);
  const top = Math.max(0, ...values);
  const topDow = top > 0 ? WEEK_ORDER[values.indexOf(top)] : null;

  return (
    <section className="part weekday-card">
      <SectionTitle>{t('Spending by weekday')}</SectionTitle>
      {chips}
      {q.isError && <p className="form-error">{(q.error as Error).message}</p>}
      {q.data && top === 0 && <Empty text={t('No spending in this range.')} />}
      {q.data && top > 0 && (
        <>
          <div className="chart-ltr">
            <Bars
              values={values}
              labels={WEEK_ORDER.map((d) => weekdayName(d, 'short'))}
              // 2.5.0 polish: the same rule as Home's "This week": neutral bars, the top one in the one accent
              color="var(--bar-quiet)"
              highlightColor={COLORS.accent}
              ariaLabel={t('Average spending per weekday')}
            />
          </div>
          {topDow !== null && (byDow.get(topDow)?.spendDays ?? 2) > 1 && (
            <p className="small">
              {t('You spend the most on {day}: {amount} on average.', { day: weekdayName(topDow, 'long'), amount: fmt(wholeUnits(top)) })}
            </p>
          )}
          <p className="tiny mute">{t('Regular bills, like rent, are left out. Average = what you spent on that weekday ÷ how many of that weekday the range has (up to today).')}</p>
        </>
      )}
    </section>
  );
}

interface TagReport { tags: { tag: string; total: number; count: number }[]; total: number; untagged: number }

/** Spending per #tag (an expense with two tags counts under both). */
export function TagSpending({ year }: { year: number }) {
  const { fmt } = useApp();
  const { from, to, chips } = useRange(year);
  const q = useQuery({
    queryKey: ['reports-tags', from, to],
    queryFn: () => api<TagReport>(`/reports/tags?from=${from}&to=${to}`),
    placeholderData: (p) => p,
  });
  const rows = q.data?.tags ?? [];
  const max = Math.max(1, ...rows.map((r) => r.total));
  return (
    <section className="part tags-card">
      <SectionTitle>{t('Spending by tag')}</SectionTitle>
      {chips}
      {q.isError && <p className="form-error">{(q.error as Error).message}</p>}
      {q.data && rows.length === 0 && <Empty text={t('No tagged spending in this range. Add #tags to expenses to see them here.')} />}
      {rows.map((r) => (
        <div key={r.tag} className="tag-row">
          <div className="row between small">
            <bdi className="tag">#{r.tag}</bdi>
            <span>
              <strong>{fmt(r.total)}</strong> <span className="tiny mute">· {r.count === 1 ? t('1 expense') : t('{n} expenses', { n: r.count })}</span>
            </span>
          </div>
          <div className="bar thin">
            <div className="bar-fill" style={{ transform: `scaleX(${r.total / max})`, background: COLORS.accent }} />
          </div>
        </div>
      ))}
      {q.data && rows.length > 0 && (
        <p className="tiny mute">
          {t('Without a tag: {amount}. An expense with two tags counts under both.', { amount: fmt(q.data.untagged) })}
        </p>
      )}
    </section>
  );
}
