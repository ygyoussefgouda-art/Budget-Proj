import {
  Banknote,
  ChevronDown,
  ChevronRight,
  Landmark,
  LineChart,
  Coins,
  Scale,
  type LucideIcon,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { SettingsForm } from '../components/BudgetForms';
import { IncomePanel } from '../components/IncomeSheet';
import { useAddExpense } from '../components/AddExpense';
import { GoalTank } from '../components/GoalTank';
import { ForecastLine } from '../components/Forecast';
import { CategoryIcon, useCategoryColor } from '../components/CategoryIcon';
import Illustration from '../components/Illustration';
import { ACCOUNT_ICONS } from '../components/AccountPicker';
import { DayMark, dayLabel, groupByDay, manyMonths } from '../components/Ledger';
import { Sheet } from '../components/Overlays';
import { QueuedList } from '../components/OfflineQueue';
import { DueList } from '../components/Recurring';
import { PaydayDue } from '../components/Payday';
import { PlannedDue } from '../components/Planned';
import { dailyAllowance, goalProgress, goalPct, periodRange, type RecurringRule } from '../domain/calc';
import { wholeUnits } from '../domain/money';
import { locale, t } from '../i18n';
import { BudgetAlerts, MonthBar, TxnTile } from '../components/rows';
import { Tide } from '../components/Tide';
import { useUncovered } from '../components/covered';
import { Card, COLORS, Empty, HeroAmount, IconButton, SectionTitle } from '../components/ui';
import { useSevenDays } from '../components/WeekGlasses';
import { dayMonth, monthLabel, shortDate, thisMonth, todayIso, useApp } from '../state';


export default function Dashboard() {
  const { data, summary: s, fmt, month, startDay, user } = useApp();
  const nav = useNavigate();
  const [settingsOpen, setSettingsOpen] = useState(false);
  // 2.2.0: the Income quick action and the Income line under "How this adds up" open everything coming in (fixed + extra).
  const [incomeOpen, setIncomeOpen] = useState(false);
  const colorOf = useCategoryColor();
  const [params, setParams] = useSearchParams();
  // The Android home-screen shortcut and the tour open /?add=expense: show the Add expense sheet right away.
  const addExpense = useAddExpense();
  useEffect(() => {
    if (params.get('add') === 'expense') addExpense();
    if (params.has('add')) setParams({}, { replace: true });
  }, [params, setParams, addExpense]);
  if (!data || !s) return null;

  const left = s.moneyLeft;
  const usageIncome = s.income === 0 ? (s.actualTotal > 0 ? 1 : 0) : s.actualTotal / s.income;
  // Biggest first: "Where it went" shows the top three.
  const slices = s.rows.filter((r) => r.catId !== null && r.actual > 0).sort((a, b) => b.actual - a.actual);
  const sliceTotal = slices.reduce((sum, r) => sum + r.actual, 0);
  // Only for the budget month we're in: what's left ÷ going-out days remaining (today included; 5.0.2).
  const allowance = dailyAllowance(left, todayIso(), month, startDay, user.spendDays);
  // 4.2.0: days in this budget month, for the "Day 6 of 31" label and the even-pace mark
  const range = periodRange(month, startDay);
  const monthDays = Math.round((Date.parse(`${range.last}T00:00:00Z`) - Date.parse(`${range.from}T00:00:00Z`)) / 86_400_000) + 1;
  // 5.5.4: money left vs month left after today (spending within today's share is on track)
  const pace = allowance && s.income > 0 ? (allowance.calendarDays - 1) / monthDays : null;
  // 5.7.1 (owner): the money in the accounts is the main number. It is today's, so another month shows its own budget left.
  const active = (data.accounts ?? []).filter((a) => !a.archived);
  const total = active.length && month === thisMonth(startDay) ? active.reduce((sum, a) => sum + a.balance, 0) : null;
  const recentMonths = manyMonths(data.recent);
  // A month with no income and nothing logged: show the first step instead of a wall of zeros.
  const fresh = s.income === 0 && s.actualTotal === 0 && s.plannedTotal === 0;

  return (
    <div className="page">
      {/* 4.2.0 rework (owner approved the mockups): the month is the header; the logo and greeting gave way to the
          money. 2.2.0 (owner): Settings lives under More only, not on Home. */}
      <header className="page-header home-head">
        <h1 className="sr-only">{t('Home')}</h1>
        <MonthBar />
        <IconButton icon={LineChart} label={t('Reports')} onClick={() => nav('/reports')} />
      </header>

      {(!fresh || total !== null) && (
        <section className="tide" aria-label={total === null ? t('Your budget left') : t('Total money')}>
          <Tide left={left} income={s.income} pace={pace} total={total} label={left < 0 ? t('over this month') : t('Your budget left')}>
            {!fresh && (
              <Spendable left={left} allowance={allowance} withLeft={total !== null} onFix={() => (s.income > 0 ? nav('/budget') : setSettingsOpen(true))} hasIncome={s.income > 0} />
            )}
          </Tide>
        </section>
      )}

      {fresh && (
        <Card className="first-step">
          <Illustration name="wallet" />
          <h2 className="first-step-title">{t("Start with this month's income")}</h2>
          <p className="mute small">
            {t('Enter what you get for {month}. Masrofy then shows what is left and how much you can spend each day.', { month: monthLabel(month) })}
          </p>
          <button type="button" className="btn primary block" onClick={() => setSettingsOpen(true)}>
            {t('Set your income')}
          </button>
        </Card>
      )}

      {/* The three everyday entries besides an expense (that one is the + in the bar), as one plain strip */}
      <div className="tide-strip" role="group" aria-label={t('Quick actions')}>
        <StripAction icon={Banknote} label={t('Income')} onClick={() => setIncomeOpen(true)} />
        <StripAction icon={Coins} label={t('Save')} onClick={() => nav('/savings')} />
        <StripAction icon={Scale} label={t('Pay back')} onClick={() => nav('/loans')} />
      </div>

      {/* What needs doing comes first, then what you just did */}

      <BudgetAlerts rows={s.rows} />
      <PaydayDue />
      <DueList />
      <PlannedDue />
      <QueuedList categories={data.categories} currency={user.currency} />

      <section className="ledger">
        <SectionTitle
          trailing={
            <Link to="/expenses" className="link">
              {t('See all')}
            </Link>
          }
        >
          {t('Recent transactions')}
        </SectionTitle>
        {data.recent.length === 0 && <Empty text={t('Nothing logged yet.')} />}
        {groupByDay(data.recent).map(([day, rows]) => (
          <section key={day} className="ledger-day" aria-label={dayLabel(day)}>
            <h3 className="day-mark">
              <DayMark iso={day} withMonth={recentMonths} />
            </h3>
            <div>
              {rows.map((x) => (
                <TxnTile key={`${x.kind}-${x.id}`} t={x} />
              ))}
            </div>
          </section>
        ))}
      </section>

      {!fresh && (
        <section className="part month-facts">
          {/* 3.6.9 (critique): the line names each part ("11,900 spent · 2,500 saved · 500 repaid") */}
          <div className="facts-line">
            <span>
              {[
                t('{amount} spent', { amount: fmt(s.spending) }),
                s.netSaved !== 0 ? t('{amount} saved', { amount: fmt(s.netSaved) }) : null,
                s.repaid !== 0 ? t('{amount} repaid', { amount: fmt(s.repaid) }) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
            {allowance && (
              <span className="facts-day">
                {t('Day {d} of {n}', { d: monthDays - allowance.calendarDays + 1, n: monthDays })}
                {pace !== null && s.actualTotal <= s.income && <> · {1 - Math.max(0, Math.min(1, usageIncome)) >= pace ? t('On track') : t('Spending fast')}</>}
              </span>
            )}
          </div>
          {/* 3.0.0: where the month is heading at this pace (hidden until there's enough to go on) */}
          <ForecastLine />
          {/* The sum behind the number: income minus everything spent or set aside this month (3.6.9: folded away) */}
          <details className="hero-details">
            <summary className="hero-details-toggle">
              {t('How this adds up')}
              <ChevronDown size={16} className="hero-details-chev" aria-hidden="true" />
            </summary>
            <div className="hero-sum">
              <SumRow label={t('Income')} value={fmt(s.income)} hint={s.extraIncome > 0 ? t('incl. {amount} extra', { amount: fmt(s.extraIncome) }) : t('Change income')} onClick={() => setIncomeOpen(true)} />
              {/* 2.1.0: no minus signs here. These are what the income went to; saving isn't a loss. */}
              <SumRow label={t('Spent')} value={fmt(s.spending)} onClick={() => nav('/expenses')} />
              {s.netSaved !== 0 && <SumRow label={t('Saved')} value={fmt(s.netSaved)} onClick={() => nav('/savings')} />}
              {s.repaid !== 0 && <SumRow label={t('Repaid')} value={fmt(s.repaid)} onClick={() => nav('/loans')} />}
            </div>
          </details>
          {s.unallocated !== 0 && s.income > 0 && (
            <p className={`tiny ${s.unallocated < 0 ? 'is-over' : 'mute'}`}>
              {s.unallocated < 0
                ? t('Your plan is {amount} over your income. Lower a category.', { amount: fmt(-s.unallocated) })
                : t('{amount} of income is not planned yet.', { amount: fmt(s.unallocated) })}
            </p>
          )}
        </section>
      )}

      {!fresh && month === thisMonth(startDay) && <WeekChart />}

      <AccountsLine />

      {/* 2.1.0: Home is a glance. The four number tiles, the big ring and "Budget usage" are gone; the ring lives on Reports. */}
      <GoalStrip />

      {/* 3.6.9 (critique): Home answers "what's left" first; the breakdowns come after what you just did */}
      <Upcoming />

      {slices.length > 0 && (
        <section className="part where">
          <SectionTitle trailing={<Link to="/reports" className="link">{t('See all')}</Link>}>{t('Where it went')}</SectionTitle>
          <ul className="legend">
            {slices.slice(0, 3).map((x) => (
              <li key={x.catId}>
                <span className="dot" style={{ background: colorOf({ id: x.catId ?? undefined, name: x.name }) }} />
                <span className="grow ellipsis">{x.name}</span>
                <span className="legend-pct">{Math.round((x.actual / sliceTotal) * 100)}%</span>
                <strong className="legend-amount">{fmt(x.actual)}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Sheet open={incomeOpen} onClose={() => setIncomeOpen(false)} title={`${t('Income')} · ${monthLabel(month)}`}>
        {incomeOpen && (
          <IncomePanel
            onEditMonthly={() => {
              setIncomeOpen(false);
              setSettingsOpen(true);
            }}
          />
        )}
      </Sheet>
      <Sheet open={settingsOpen} onClose={() => setSettingsOpen(false)} title={`${t('Income & plans')} · ${monthLabel(month)}`}>
        {settingsOpen && <SettingsForm onDone={() => setSettingsOpen(false)} />}
      </Sheet>


    </div>
  );
}

/**
 * 6.1.10 (critique: Home whispered its most useful number): under all the money, what can be spent a day, then what it
 * comes from. Over the budget: by how much, and the one thing to do about it. Like the water, it waits for an open sheet.
 */
function Spendable(props: { left: number; allowance: ReturnType<typeof dailyAllowance>; withLeft: boolean; hasIncome: boolean; onFix: () => void }) {
  const { fmt } = useApp();
  const { left, allowance, withLeft, hasIncome } = useUncovered(props);
  if (left < 0) {
    return (
      <div className="tide-day">
        {withLeft && <p className="tide-perday is-over"><strong><HeroAmount text={fmt(-left)} /></strong> {t('over your budget')}</p>}
        <button type="button" className="btn tonal small" onClick={props.onFix}>{hasIncome ? t('See what went over') : t('Set your income')}</button>
      </div>
    );
  }
  const budget = withLeft && (hasIncome || left > 0) ? t('Your budget left: {amount}', { amount: fmt(left) }) : null;
  if (!allowance) return budget && <div className="tide-day"><p className="tide-left">{budget}</p></div>;
  const until = t('until {date}', { date: dayMonth(allowance.until) }).replace(/ /g, '\u00a0'); // one piece: never "31 / Dec"
  return (
    <div className="tide-day">
      <p className="tide-perday">
        <strong><HeroAmount text={fmt(wholeUnits(allowance.perDay))} /></strong>{' '}
        {allowance.dayOff ? t('a day on your other days') : allowance.calendarDays === 1 ? t('to spend today') : t('a day to spend')}
      </p>
      <p className="tide-left">
        {allowance.dayOff && <>{t('Day off today')} · </>}
        {budget ? (allowance.calendarDays === 1 ? budget : `${budget} ${until}`) : allowance.calendarDays === 1 ? t('The last day of this month') : until}
      </p>
    </div>
  );
}

/** Spending per day over the last seven days, today in the main colour. 6.1.10: the same days as the glasses on Expenses. */
function WeekChart() {
  const { fmt } = useApp();
  const today = todayIso();
  const { week } = useSevenDays(today);
  const days = week.map((x) => x.day);
  const sums = week.map((x) => x.total);
  const total = sums.reduce((s, v) => s + v, 0);
  const max = Math.max(1, ...sums);
  const label = (iso: string) => new Intl.DateTimeFormat(locale(), { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
  return (
    <section className="part week">
      <div className="week-head">
        <span>{t('Last 7 days')}</span>
        <span className="num">{fmt(total)}</span>
      </div>
      <div className="week-bars" role="img" aria-label={t('Spending per day, last 7 days: {amount} in total', { amount: fmt(total) })}>
        {days.map((iso, k) => (
          <div key={iso} className={`week-day ${iso === today ? 'today' : ''}`}>
            <span className="week-bar" style={{ height: `${Math.max(6, (sums[k] / max) * 70)}px` }} />
            {label(iso)}
          </div>
        ))}
      </div>
    </section>
  );
}

/** One line of the sum behind the number ("Spent − 11,900 EGP"); tapping it opens where that number comes from. */
function SumRow({ label, value, hint, onClick }: { label: string; value: string; hint?: string; onClick: () => void }) {
  return (
    <button type="button" className="sum-row" onClick={onClick}>
      <span className="mute">{label}</span>
      {hint && <span className="sum-hint">{hint}</span>}
      <span className="sum-value">{value}</span>
      <ChevronRight size={16} className="flip-rtl mute" aria-hidden="true" />
    </button>
  );
}

function StripAction({ icon: Icon, label, onClick }: { icon: LucideIcon; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}>
      <Icon size={18} aria-hidden="true" />
      {label}
    </button>
  );
}

/** Savings goals in a sideways row, each a small tank filled to the share saved (5.7.0). Hidden when there are none. */
function GoalStrip() {
  const { data, fmt } = useApp();
  const goals = data?.goals ?? [];
  if (!goals.length) return null;
  return (
    <section className="goal-strip-wrap" aria-label={t('Savings goals')}>
      <SectionTitle trailing={<Link to="/savings" className="link">{t('See all')}</Link>}>{t('Savings goals')}</SectionTitle>
      <div className="goal-strip">
        {goals.map((g) => {
          const bal = g.balance ?? 0;
          const p = goalProgress(g, bal);
          return (
            <Link key={g.id} to={`/savings/${g.id}`} className="goal-card">
              <span className="goal-top">
                <strong className="goal-name">{g.name}</strong>
                <span className="goal-pct">{goalPct(p)}%</span>
              </span>
              <span className="goal-amount">{fmt(bal)}</span>
              <span className="goal-of">{t('of {amount}', { amount: fmt(g.target) })}</span>
              <GoalTank progress={p} />
            </Link>
          );
        })}
      </div>
    </section>
  );
}

/** Fintech's "Scheduled payments": the next recurring expenses with their dates. Hidden when there are none. */
function Upcoming() {
  const { data, fmt } = useApp();
  const q = useQuery({ queryKey: ['recurring'], queryFn: () => api<{ rules: RecurringRule[] }>('/recurring') });
  const next = (q.data?.rules ?? [])
    .filter((r) => !r.paused && r.nextDate)
    .sort((a, b) => (a.nextDate! < b.nextDate! ? -1 : 1))
    .slice(0, 3);
  if (!next.length) return null;
  return (
    <section className="part upcoming">
      <SectionTitle trailing={<Link to="/expenses?recurring=1" className="link">{t('See all')}</Link>}>{t('Upcoming payments')}</SectionTitle>
      {next.map((r) => {
        const cat = data?.categories.find((c) => c.id === r.categoryId);
        return (
          <div key={r.id} className="txn">
            <CategoryIcon cat={cat ?? { name: r.description }} fallbackColor={COLORS.text} />
            <div className="txn-main">
              <div className="txn-title">{r.description || cat?.name}</div>
              <div className="tiny mute">{t('Next: {date}', { date: shortDate(r.nextDate!) })}</div>
            </div>
            <span className="txn-amount">{fmt(r.amount)}</span>
          </div>
        );
      })}
    </section>
  );
}

/**
 * 4.0.0: the user's accounts. 4.2.0 rework: a short list of them (up to four), each opening its own page. 5.7.1: the
 * total itself moved to the top of Home.
 */
function AccountsLine() {
  const { data, fmt } = useApp();
  const accounts = (data?.accounts ?? []).filter((a) => !a.archived);
  if (!accounts.length) return null;
  return (
    <section className="part accounts-card" aria-label={t('Accounts')}>
      <Link to="/accounts" className="accounts-line">
        <span className="grow">
          <strong className="accounts-title">{t('Your accounts')}</strong>
          <span className="tiny mute"> · {accounts.length === 1 ? t('1 account') : t('{n} accounts', { n: accounts.length })}</span>
        </span>
        <ChevronRight size={16} className="flip-rtl mute" aria-hidden="true" />
      </Link>
      {accounts.slice(0, 4).map((a) => {
          const Icon = ACCOUNT_ICONS[a.kind] ?? Landmark;
          return (
            <Link key={a.id} to={`/accounts/${a.id}`} className="txn account-row">
              <span className="account-icon" aria-hidden="true">
                <Icon size={18} />
              </span>
              <span className="txn-main txn-title">{a.name}</span>
              <span className={`txn-amount ${a.balance < 0 ? 'is-over' : ''}`}>{fmt(a.balance)}</span>
            </Link>
          );
        })}
    </section>
  );
}
