/**
 * 3.0.0 Phase B, Reports → Patterns (docs/PLAN-3.0.md): up to three plain facts from the account's own spending.
 * The server does the counting (GET /api/patterns); this only decides which facts are worth saying.
 */
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, Repeat, Scale } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { api } from '../api';
import { wholeUnits } from '../domain/money';
import { monthFact, weekendFact, type Patterns } from '../domain/patterns';
import { iso } from '../domain/groups';
import { t } from '../i18n';
import { useApp } from '../state';
import { useOverlay } from './Overlays';
import { Empty, SectionTitle } from './ui';


function Fact({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="pattern-fact">
      <span className="pattern-icon" aria-hidden="true">
        {icon}
      </span>
      <div className="grow">{children}</div>
    </div>
  );
}

export function PatternsCard() {
  const { data, fmt, refresh } = useApp();
  const { toast } = useOverlay();
  const [busy, setBusy] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['patterns'], queryFn: () => api<Patterns>('/patterns') });
  if (!q.data && !q.isError) return null;

  const p = q.data;
  const wk = p ? weekendFact(p.weekend) : null;
  const mo = p ? monthFact(p.month) : null;
  const rep = (p?.repeating ?? []).slice(0, 3);
  const catName = (id: number) => data?.categories.find((c) => c.id === id)?.name ?? '';
  const money = (n: number) => fmt(wholeUnits(n));

  const makeRecurring = async (r: Patterns['repeating'][number]) => {
    const key = `${r.categoryId}:${r.description}`;
    setBusy(key);
    try {
      await api('/recurring', 'POST', { categoryId: r.categoryId, amount: r.amount, description: r.description, day: Math.min(r.day, 28), autoAdd: false, paused: false });
      await refresh();
      toast(t('{name} is now a recurring expense.', { name: r.description }));
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="part patterns-card">
      <SectionTitle>{t('Patterns')}</SectionTitle>
      {q.isError && <p className="form-error">{(q.error as Error).message}</p>}
      {p && !wk && !mo && rep.length === 0 && <Empty text={t('Nothing stands out yet. Patterns show up after a few weeks of expenses.')} />}
      {wk && p?.weekend && (
        <Fact icon={<CalendarClock size={18} />}>
          <p className="small">
            {wk.more
              ? t('You spend more on weekends: {weekend} a day, against {weekday} on weekdays.', {
                  weekend: money(p.weekend.weekendPerDay),
                  weekday: money(p.weekend.weekdayPerDay),
                })
              : t('You spend less on weekends: {weekend} a day, against {weekday} on weekdays.', {
                  weekend: money(p.weekend.weekendPerDay),
                  weekday: money(p.weekend.weekdayPerDay),
                })}
          </p>
        </Fact>
      )}
      {mo && p?.month && (
        <Fact icon={<Scale size={18} />}>
          <p className="small">
            {mo.pct > 0
              ? t("You've spent {pct}% more than usual by this point of the month ({amount} so far).", { pct: mo.pct, amount: money(p.month.thisSoFar) })
              : t("You've spent {pct}% less than usual by this point of the month ({amount} so far).", { pct: -mo.pct, amount: money(p.month.thisSoFar) })}
          </p>
        </Fact>
      )}
      {rep.map((r) => {
        const key = `${r.categoryId}:${r.description}`;
        return (
          <Fact key={key} icon={<Repeat size={18} />}>
            <p className="small">
              {t('{name} ({amount}, {category}) came up in {n} of the last 4 months.', {
                name: iso(r.description),
                amount: money(r.amount),
                category: iso(catName(r.categoryId)),
                n: r.months,
              })}
            </p>
            <button type="button" className="btn small tonal" disabled={busy === key} onClick={() => makeRecurring(r)}>
              {t('Make recurring')}
            </button>
          </Fact>
        );
      })}
      {p && (wk || mo || rep.length > 0) && <p className="tiny mute">{t('Counted from your own expenses. Recurring expenses are left out.')}</p>}
    </section>
  );
}
