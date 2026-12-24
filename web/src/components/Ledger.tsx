import { locale, t } from '../i18n';
import { shortDate, todayIso } from '../state';

/** Rows (already newest first) split into [date, rows] groups, keeping the order. */
export function groupByDay<T extends { date: string }>(items: T[]): [string, T[]][] {
  const out: [string, T[]][] = [];
  for (const x of items) {
    const last = out[out.length - 1];
    if (last && last[0] === x.date) last[1].push(x);
    else out.push([x.date, [x]]);
  }
  return out;
}

export const yesterdayIso = () => {
  const [y, m, d] = todayIso().split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
};

/** "Today", "Yesterday" or the short date. */
export function dayLabel(iso: string) {
  return iso === todayIso() ? t('Today') : iso === yesterdayIso() ? t('Yesterday') : shortDate(iso);
}

/** The rows cover more than one calendar month, so a day number alone wouldn't say which day it is. */
export const manyMonths = (items: { date: string }[]) => new Set(items.map((x) => x.date.slice(0, 7))).size > 1;

/** The day in a ledger's margin: its number, and the weekday (or the month, in a list that covers several). */
export function DayMark({ iso, withMonth }: { iso: string; withMonth: boolean }) {
  const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale(), { ...o, timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
  return (
    <>
      <strong>{part({ day: 'numeric' })}</strong>
      <span>
        {part(withMonth ? { month: 'short' } : { weekday: 'short' })}
        {withMonth && iso.slice(0, 4) !== todayIso().slice(0, 4) && ` ${part({ year: 'numeric' })}`}
      </span>
    </>
  );
}
