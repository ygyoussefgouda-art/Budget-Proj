import { useQuery } from '@tanstack/react-query';
import { api } from '../api';
import type { Expense } from '../domain/calc';
import { dayLevels, lastDays } from '../domain/week';
import { locale, t } from '../i18n';
import { shortDate, todayIso, useApp } from '../state';
import { GoalTank } from './GoalTank';

const part = (iso: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(locale(), { ...o, timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));

/** Whole units without the currency, short enough for a glass ("1,250", "125K"). The button's label has the exact amount. */
export const brief = (minor: number) =>
  new Intl.NumberFormat(locale(), { maximumFractionDigits: 0, notation: minor >= 10_000_000 ? 'compact' : 'standard' }).format(minor / 100);

/** The seven days that end with `end`, each with its total. Home's chart and the glasses share it, so they always agree. */
export function useSevenDays(end: string, filter = '') {
  const days = lastDays(end);
  const params = new URLSearchParams(filter);
  params.set('limit', '300');
  params.set('from', days[0]);
  params.set('to', end);
  const q = useQuery({
    queryKey: ['expenses', params.toString()],
    queryFn: () => api<{ items: Expense[] }>(`/expenses?${params}`),
    placeholderData: (p) => p,
  });
  return { week: dayLevels(days, q.data?.items ?? []) };
}

/**
 * 6.0.0 (owner's pick): the last seven days as glasses of the app's water, filled by what was spent on each. Tapping
 * one shows only that day in the list below; tapping it again shows the month. `filter` is what the list is filtered
 * by (search, category, tag), so the glasses always tell the same story as the list.
 */
export function WeekGlasses({ end, filter, day, onDay }: { end: string; filter: string; day: string | null; onDay: (day: string | null) => void }) {
  const { fmt } = useApp();
  const { week } = useSevenDays(end, filter);
  const today = todayIso();
  return (
    <div className="glasses" role="group" aria-label={end === today ? t('The last seven days') : t('Seven days to {date}', { date: shortDate(end) })}>
      {week.map((g) => (
        <button
          key={g.day}
          type="button"
          className={`glass ${g.day === today ? 'is-today' : ''}`}
          aria-pressed={day === g.day}
          aria-label={`${g.day === today ? t('Today') : `${part(g.day, { weekday: 'long' })}, ${shortDate(g.day)}`}: ${t('{amount} spent', { amount: fmt(g.total) })}`}
          onClick={() => onDay(day === g.day ? null : g.day)}
        >
          <span className="glass-n">{g.total > 0 ? brief(g.total) : ''}</span>
          <GoalTank progress={g.level} />
          <span className="glass-day">{part(g.day, end === today ? { weekday: 'short' } : { day: 'numeric', month: 'short' })}</span>
        </button>
      ))}
    </div>
  );
}
