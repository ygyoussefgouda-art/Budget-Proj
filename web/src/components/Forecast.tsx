import { useQuery } from '@tanstack/react-query';
import { ChevronRight, TrendingDown, TrendingUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { api } from '../api';
import { forecast, type Forecast, type ForecastInput } from '../domain/forecast';
import { wholeUnits } from '../domain/money';
import { locale, t } from '../i18n';
import { thisMonth, tidyDate, useApp } from '../state';
import { Sheet } from './Overlays';

/** "30 Nov": the forecast always talks about days of the month on screen. */
const dayMonth = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return tidyDate(new Date(y, m - 1, d).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }));
};

/**
 * 3.0.0 Smart forecast on Home (docs/PLAN-3.0.md): one line in the band under the daily allowance,
 * "At this pace you'll have about 1,250 EGP left on 30 Nov" (or when the money runs out), and a sheet that
 * shows how it was worked out and which categories move it most. Only for the current budget month, and
 * only when there is enough to go on (the maths decides: domain/forecast.ts).
 */
/**
 * The forecast for the budget month on screen (null for another month, while loading, or without enough data to
 * say anything). One shared query: Home's line, Budget's pace notes and the weekly note all read the same numbers.
 */
export function useForecast(): { f: Forecast; input: ForecastInput } | null {
  const { month, startDay, summary: s, data } = useApp();
  const isCurrent = month === thisMonth(startDay);
  const q = useQuery({
    // Refetch whenever this month's spending changes (an expense added, edited or deleted)
    queryKey: ['forecast', month, s?.spending ?? 0, data?.expenses.length ?? 0],
    queryFn: () => api<ForecastInput>(`/forecast?month=${month}`),
    enabled: isCurrent && !!s,
    staleTime: 60_000,
    placeholderData: (p) => p,
  });
  return useMemo(() => {
    if (!isCurrent || !s || !q.data) return null;
    const f = forecast(q.data, s.moneyLeft);
    return f.show ? { f, input: q.data } : null;
  }, [isCurrent, s, q.data]);
}

export function ForecastLine() {
  const { summary: s, fmt, catName } = useApp();
  const [open, setOpen] = useState(false);
  const fc = useForecast();
  if (!s || !fc) return null;
  const { f, input } = fc;
  const q = { data: input };
  const money = (minor: number) => fmt(wholeUnits(minor));
  const end = dayMonth(q.data.last);
  const short = f.projectedLeft < 0;
  const Icon = f.runOut ? TrendingDown : TrendingUp;

  return (
    <>
      <button type="button" className="allowance small forecast-line" onClick={() => setOpen(true)}>
        <Icon size={15} aria-hidden="true" />
        <span className="grow">
          {f.runOut
            ? t('At this pace the money runs out around {date}.', { date: dayMonth(f.runOut) })
            : t("At this pace you'll have about {amount} left on {date}.", { amount: money(f.projectedLeft), date: end })}
        </span>
        <ChevronRight size={16} className="flip-rtl" aria-hidden="true" />
      </button>

      <Sheet open={open} onClose={() => setOpen(false)} title={t("This month's forecast")}>
        {open && (
          <div className="forecast-sheet">
            <dl className="wrapup-lines">
              <div>
                <dt>{t('Money left now')}</dt>
                <dd>{money(s.moneyLeft)}</dd>
              </div>
              {f.billsCount > 0 && (
                <div>
                  <dt>{f.billsCount === 1 ? t('1 bill still due') : t('{n} bills still due', { n: f.billsCount })}</dt>
                  <dd>{money(-f.billsTotal)}</dd>
                </div>
              )}
              <div>
                <dt>
                  {t('Everyday spending')}
                  <span className="tiny mute block">
                    {f.daysLeft === 1
                      ? t('about {amount} on the last day', { amount: money(f.perDay) })
                      : t('about {amount} a day for {n} days', { amount: money(f.perDay), n: f.daysLeft })}
                  </span>
                </dt>
                {/* negative through the formatter, so in Arabic the minus stays beside the number */}
                <dd>{money(-f.everyday)}</dd>
              </div>
              <div className={`forecast-total ${short ? 'is-short' : ''}`}>
                <dt>{short ? t('About short by {date}', { date: end }) : t('About left on {date}', { date: end })}</dt>
                <dd>{money(Math.abs(f.projectedLeft))}</dd>
              </div>
            </dl>

            {f.top.length > 0 && (
              <>
                <h3 className="forecast-head">{t('What moves it most')}</h3>
                <ul className="forecast-top">
                  {f.top.map((c) => (
                    <li key={c.categoryId}>
                      <div className="row between">
                        <strong>{catName(c.categoryId)}</strong>
                        <span className="small mute">{t('about {amount} a day', { amount: money(c.perDay) })}</span>
                      </div>
                      <p className="tiny mute">
                        {c.cutLeft >= 0
                          ? t('Keep it to {perDay} a day and you finish with about {left}.', { perDay: money(c.cutPerDay), left: money(c.cutLeft) })
                          : t('Keep it to {perDay} a day and you finish about {short} short.', { perDay: money(c.cutPerDay), short: money(-c.cutLeft) })}
                      </p>
                    </li>
                  ))}
                </ul>
              </>
            )}

            <p className="tiny mute forecast-note">
              {t("Worked out from this month so far and your last 3 months, at your current pace. It's a projection, not a promise.")}
            </p>
            <button type="button" className="btn primary block" data-autofocus onClick={() => setOpen(false)}>
              {t('Done')}
            </button>
          </div>
        )}
      </Sheet>
    </>
  );
}
