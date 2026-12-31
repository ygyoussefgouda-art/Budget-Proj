import { curLabel } from '../domain/money';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { compactMoney, PairBars } from '../components/charts';
import { PatternsCard } from '../components/Patterns';
import { YearReview } from '../components/YearReview';
import { MonthCompare, TagSpending, WeekdaySpending } from '../components/ReportCards';
import { River } from '../components/River';
import { MonthBar } from '../components/rows';
import { COLORS, IconButton, KV, PageHeader, SectionTitle } from '../components/ui';
import { isRtl, locale, t } from '../i18n';
import { fmtMoney, wholeUnits } from '../domain/money';
import { thisMonth, tidyDate, useApp } from '../state';

/** 4.1.4: spent bars stay neutral (only saved uses the accent), a step quieter than the text. */
const SPENT_BAR = 'var(--bar-quiet)';

interface MonthTotals { month: string; hasBudget: boolean; income: number; spent: number; saved: number; repaid: number }

/** Short month names in the current language ("Jan" / "يناير"). */
const shortMonths = () => Array.from({ length: 12 }, (_, i) => tidyDate(new Date(2000, i, 1).toLocaleDateString(locale(), { month: 'short' })));

export default function Reports() {
  const { fmt, startDay, user } = useApp();
  // Year table: numbers only (the currency is said once under it), so all six columns fit a phone (2.1.2).
  const num = (minor: number) => fmtMoney(minor, '');
  const nav = useNavigate();
  const [year, setYear] = useState(new Date().getFullYear());
  const [review, setReview] = useState<number | null>(null); // 4.0.0: Year in review for this year
  const q = useQuery({
    queryKey: ['reports', year],
    queryFn: () => api<{ months: MonthTotals[] }>(`/reports/year?y=${year}`),
    placeholderData: (p) => p,
  });
  const months = q.data?.months ?? [];
  const spent = months.reduce((s, m) => s + m.spent, 0);
  const saved = months.reduce((s, m) => s + m.saved, 0);
  const repaid = months.reduce((s, m) => s + m.repaid, 0);
  const active = months.filter((m) => m.spent > 0).length;
  const names = shortMonths();
  // Chart labels: initials in English, month numbers in Arabic (initials repeat there).
  const chartLabels = isRtl() ? names.map((_, i) => String(i + 1)) : names.map((s) => s[0]);

  return (
    <div className="page reports-page">
      <PageHeader title={t('Reports')} left={<IconButton icon={ArrowLeft} label={t('Back')} onClick={() => nav('/')} flip />} />
      {/* 6.1.0: one month switch for the river and the comparison under it (the same month as Home and Budget) */}
      <MonthBar />
      <River />
      <MonthCompare />
      <PatternsCard />
      <WeekdaySpending year={year} />
      <TagSpending year={year} />

      <section className="part year-part">
      <SectionTitle>{t('Year overview')}</SectionTitle>
      {q.isLoading && <p className="tiny mute">{t('Loading')}…</p>}
      {q.isError && (
        <p className="form-error">
          {(q.error as Error).message}{' '}
          <button type="button" className="btn text small" onClick={() => q.refetch()}>
            {t('Try again')}
          </button>
        </p>
      )}
      <div className="month-bar">
        <button className="icon-btn" aria-label={t('Previous year')} onClick={() => setYear(year - 1)}>
          <ChevronLeft size={22} className="flip-rtl" />
        </button>
        <strong className="year">{year}</strong>
        <button className="icon-btn" aria-label={t('Next year')} onClick={() => setYear(year + 1)}>
          <ChevronRight size={22} className="flip-rtl" />
        </button>
      </div>

        <KV k={t('Spent on expenses')} v={fmt(spent)} bold />
        <KV k={t('Net saved')} v={fmt(saved)} color={COLORS.accent} bold />
        <KV k={t('Loans repaid')} v={fmt(repaid)} color={repaid > 0 ? COLORS.amber : undefined} bold />
        <KV k={t('Average monthly spending')} v={fmt(active === 0 ? 0 : wholeUnits(Math.floor(spent / active)))} bold />
      {active > 0 && (
        <button type="button" className="btn tonal block" onClick={() => setReview(year)}>
          <Sparkles size={18} aria-hidden="true" /> {t('Your {year} in review', { year })}
        </button>
      )}
      </section>
      {review !== null && <YearReview year={review} onClose={() => setReview(null)} />}

      <section className="part">
        <SectionTitle
          trailing={
            <span className="tiny mute row gap">
              <span className="dot" style={{ background: SPENT_BAR }} /> {t('Spent')}
              <span className="dot" style={{ background: COLORS.accent, marginInlineStart: 8 }} /> {t('Saved')}
            </span>
          }
        >
          {t('Spending vs savings')}
        </SectionTitle>
        {months.length > 0 && (
          <div className="chart-ltr">
            <PairBars
              a={months.map((m) => m.spent)}
              b={months.map((m) => m.saved)}
              labels={chartLabels}
              colorA={SPENT_BAR}
              colorB={COLORS.accent}
              current={months.findIndex((m) => m.month === thisMonth(startDay))}
              peakText={(v) => t('{amount} saved', { amount: compactMoney(v) })}
            />
          </div>
        )}
      </section>

      <section className="part table-card">
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>{t('Month')}</th>
                <th>{t('Income')}</th>
                <th>{t('Spent')}</th>
                <th>{t('Saved')}</th>
                <th>{t('Repaid')}</th>
                <th>{t('Left')}</th>
              </tr>
            </thead>
            <tbody>
              {months.map((m, i) => {
                const left = m.income - m.spent - m.saved - m.repaid;
                return (
                  <tr key={m.month}>
                    <td>{names[i]}</td>
                    <td>{m.hasBudget ? num(m.income) : '—'}</td>
                    <td>{m.spent ? num(m.spent) : '—'}</td>
                    <td>{m.saved ? num(m.saved) : '—'}</td>
                    <td>{m.repaid ? num(m.repaid) : '—'}</td>
                    <td style={{ color: m.hasBudget && left < 0 ? COLORS.red : undefined }}>{m.hasBudget ? num(left) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      <p className="tiny mute">{t('Amounts in {currency}.', { currency: curLabel(user.currency) })} {t('Income comes from the budget of each month. A dash means nothing was recorded.')}</p>
      </section>
    </div>
  );
}
