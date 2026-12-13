import {
  Banknote,
  BellRing,
  ChevronDown,
  ChevronRight,
  Landmark,
  LineChart,
  Coins,
  Receipt,
  Scale,
  type LucideIcon,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { useDrafts } from '../capture';
import { SettingsForm } from '../components/BudgetForms';
import { IncomePanel } from '../components/IncomeSheet';
import { useAddExpense } from '../components/AddExpense';
import { useCountTo } from '../components/useCountTo';
import { ForecastLine } from '../components/Forecast';
import { CategoryIcon, useCategoryColor } from '../components/CategoryIcon';
import Illustration from '../components/Illustration';
import { ACCOUNT_ICONS } from '../components/AccountPicker';
import { Sheet } from '../components/Overlays';
import { QueuedList } from '../components/OfflineQueue';
import { DueList } from '../components/Recurring';
import { PlannedDue } from '../components/Planned';
import { dailyAllowance, goalProgress, periodRange, type Expense, type RecurringRule } from '../domain/calc';
import { wholeUnits } from '../domain/money';
import { locale, t } from '../i18n';
import { BudgetAlerts, MonthBar, TxnTile } from '../components/rows';
import { Card, COLORS, Empty, HeroAmount, IconButton, SectionTitle } from '../components/ui';
import { monthLabel, shortDate, thisMonth, todayIso, useApp } from '../state';


/** 5.0.0: payments found in bank and wallet alerts, waiting to be added (Android app; nothing in a browser). */
function FoundPayments() {
  const { user } = useApp();
  const nav = useNavigate();
  const n = useDrafts(user.id).data?.drafts.length ?? 0;
  if (!n) return null;
  return (
    <Card>
      <button type="button" className="home-drafts" onClick={() => nav('/drafts')}>
        <BellRing size={20} aria-hidden="true" />
        <span className="grow">
          <strong className="block">{n === 1 ? t('1 payment found') : t('{n} payments found', { n })}</strong>
          <span className="tiny mute block">{t('From your bank and wallet alerts. Check and add them.')}</span>
        </span>
        <ChevronRight size={18} className="flip-rtl mute" aria-hidden="true" />
      </button>
    </Card>
  );
}

export default function Dashboard() {
  const { data, summary: s, fmt, month, startDay, user } = useApp();
  const nav = useNavigate();
  const [settingsOpen, setSettingsOpen] = useState(false);
  // 2.2.0: the Income quick action and the band's Income line open everything coming in (fixed + extra).
  const [incomeOpen, setIncomeOpen] = useState(false);
  const colorOf = useCategoryColor();
  const [params, setParams] = useSearchParams();
  // The Android home-screen shortcut and the tour open /?add=expense: show the Add expense sheet right away.
  const addExpense = useAddExpense();
  useEffect(() => {
    if (params.get('add') === 'expense') addExpense();
    if (params.has('add')) setParams({}, { replace: true });
  }, [params, setParams, addExpense]);
  // 2.7.0: the big number counts to its new value after a save, so you see where the money went.
  // 4.1.2: and when you move to another month (it used to jump there).
  const shownLeft = useCountTo(s ? s.moneyLeft : null, 'home');
  if (!data || !s) return null;

  const left = s.moneyLeft;
  const usageIncome = s.income === 0 ? (s.actualTotal > 0 ? 1 : 0) : s.actualTotal / s.income;
  // Biggest first: "Where it went" shows the top three.
  const slices = s.rows.filter((r) => r.catId !== null && r.actual > 0).sort((a, b) => b.actual - a.actual);
  const sliceTotal = slices.reduce((sum, r) => sum + r.actual, 0);
  // Only for the budget month we're in: what's left ÷ going-out days remaining (today included; 5.0.2).
  const allowance = dailyAllowance(left, todayIso(), month, startDay, user.spendDays);
  // 4.2.0: days in this budget month, for the "Day 6 of 31" label and the time marker on the bar
  const range = periodRange(month, startDay);
  const monthDays = Math.round((Date.parse(`${range.last}T00:00:00Z`) - Date.parse(`${range.from}T00:00:00Z`)) / 86_400_000) + 1;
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

      {fresh ? (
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
      ) : (
        <section className="hero home-band" aria-label={t('Your budget left')}>
          {/* 2.0.0: a full-width Lime band (Coinpay-style) with the number as the hero, currency small */}
          {/* 5.5.3 (owner picked a deep-red chip for Saffron): shown only on Saffron (CSS), where red text can't be read on the band */}
          <div className="hero-label">{t('Your budget left')}{left < 0 && <span className="over-chip">{t('Over budget')}</span>}</div>
          <div className={`hero-value ${left < 0 ? 'is-over' : ''}`}>
            <HeroAmount text={fmt(shownLeft ?? left)} />
          </div>
          {/* 4.2.0 rework: what you can spend each day sits right under the number, as plain text */}
          {allowance && (s.income > 0 || s.actualTotal > 0) && (
            <div className={`band-perday ${allowance.perDay < 0 ? 'is-over' : ''}`}>
              {allowance.dayOff
                ? t('Day off. {amount} a day on your other days until {date}', { amount: fmt(wholeUnits(allowance.perDay)), date: shortDate(allowance.until) })
                : t('You can spend {amount} a day until {date}', { amount: fmt(wholeUnits(allowance.perDay)), date: shortDate(allowance.until) })}
            </div>
          )}
          <Bar2 value={usageIncome} over={s.actualTotal > s.income} timeLeft={allowance ? allowance.calendarDays / monthDays : null} />
          {/* 3.6.9 (critique): the line names each part ("11,900 spent · 2,500 saved · 500 repaid"); 4.2.0: under the
              bar, with the day of the month across from it */}
          <div className="hero-sub pace-labels">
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
              <span className="pace-day">
                {t('Day {d} of {n}', { d: monthDays - allowance.calendarDays + 1, n: monthDays })}
                {/* 5.5.4: money left vs month left after today (spending within today's share is on track), in words */}
                {s.actualTotal <= s.income && s.income > 0 && (
                  <> · {1 - Math.max(0, Math.min(1, usageIncome)) >= (allowance.calendarDays - 1) / monthDays ? t('On track') : t('Spending fast')}</>
                )}
              </span>
            )}
          </div>
          {/* The sum behind "budget left": income minus everything spent or set aside this month. 3.6.9: folded
              away (it repeated the line above); one tap shows how the number adds up. */}
          <details className="hero-details">
            <summary className="hero-details-toggle">
              {t('How this adds up')}
              <ChevronDown size={15} className="hero-details-chev" aria-hidden="true" />
            </summary>
            <div className="hero-sum">
              <SumRow label={t('Income')} value={fmt(s.income)} hint={s.extraIncome > 0 ? t('incl. {amount} extra', { amount: fmt(s.extraIncome) }) : t('Change income')} onClick={() => setIncomeOpen(true)} />
              {/* 2.1.0: no minus signs here. These are what the income went to; saving isn't a loss. */}
              <SumRow label={t('Spent')} value={fmt(s.spending)} onClick={() => nav('/expenses')} />
              {s.netSaved !== 0 && <SumRow label={t('Saved')} value={fmt(s.netSaved)} onClick={() => nav('/savings')} />}
              {s.repaid !== 0 && <SumRow label={t('Repaid')} value={fmt(s.repaid)} onClick={() => nav('/loans')} />}
            </div>
          </details>
          {/* 3.0.0: where the month is heading at this pace (hidden until there's enough to go on) */}
          <ForecastLine />
          {s.unallocated !== 0 && s.income > 0 && (
            <div className={`tiny ${s.unallocated < 0 ? 'over-note is-over' : ''}`} style={{ marginTop: 8 }}>
              {s.unallocated < 0
                ? t('Your plan is {amount} over your income. Lower a category.', { amount: fmt(-s.unallocated) })
                : t('{amount} of income is not planned yet.', { amount: fmt(s.unallocated) })}
            </div>
          )}
        </section>
      )}

      {/* Quick actions (Fintech-style): the four everyday entries, one tap each. 4.2.0: tiles right under the band */}
      <div className="quick-actions" role="group" aria-label={t('Quick actions')}>
        <QuickAction icon={Receipt} label={t('Expense')} tone="mint" onClick={addExpense} />
        <QuickAction icon={Banknote} label={t('Income')} tone="sand" onClick={() => setIncomeOpen(true)} />
        <QuickAction icon={Coins} label={t('Save')} tone="sky" onClick={() => nav('/savings')} />
        <QuickAction icon={Scale} label={t('Pay back')} tone="lavender" onClick={() => nav('/loans')} />
      </div>

      <FoundPayments />

      <AccountsLine />

      {!fresh && month === thisMonth(startDay) && <WeekChart expenses={data.expenses} />}
      <BudgetAlerts rows={s.rows} />
      <DueList />
      <PlannedDue />
      <QueuedList categories={data.categories} currency={user.currency} />

      {/* 2.1.0: Home is a glance. The four number tiles (they repeated the band above), the big ring and
          "Budget usage" (the alert above says the same) are gone; the ring lives on Reports. */}
      <GoalStrip />

      <Card>
        <SectionTitle
          trailing={
            <Link to="/expenses" className="link">
              {t('See all')}
            </Link>
          }
        >
          {t('Recent transactions')}
        </SectionTitle>
        {data.recent.length === 0 ? <Empty text={t('Nothing logged yet.')} /> : data.recent.map((x) => <TxnTile key={`${x.kind}-${x.id}`} t={x} />)}
      </Card>

      {/* 3.6.9 (critique): Home answers "what's left" first; the breakdowns come after what you just did */}
      <Upcoming />

      {slices.length > 0 && (
        <Card className="where">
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
        </Card>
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

/** Option E's "This week": spending per day, Saturday to Friday (the Egyptian week), today in lime. */
function WeekChart({ expenses }: { expenses: Expense[] }) {
  const { fmt } = useApp();
  const today = todayIso();
  const [y, m, d] = today.split('-').map(Number);
  const now = new Date(Date.UTC(y, m - 1, d));
  const back = (now.getUTCDay() + 1) % 7; // days since Saturday
  const days = Array.from({ length: 7 }, (_, k) => new Date(Date.UTC(y, m - 1, d - back + k)).toISOString().slice(0, 10));
  const sums = days.map((iso) => expenses.filter((e) => e.date === iso).reduce((s, e) => s + e.amount, 0));
  const total = sums.reduce((s, v) => s + v, 0);
  const max = Math.max(1, ...sums);
  const label = (iso: string) => new Intl.DateTimeFormat(locale(), { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
  return (
    <Card className="week">
      <div className="week-head">
        <span>{t('This week')}</span>
        <span className="num">{fmt(total)}</span>
      </div>
      <div className="week-bars" role="img" aria-label={t('Spending per day this week: {amount} in total', { amount: fmt(total) })}>
        {days.map((iso, k) => (
          <div key={iso} className={`week-day ${iso === today ? 'today' : ''}`}>
            <span className="week-bar" style={{ height: `${Math.max(6, (sums[k] / max) * 70)}px` }} />
            {label(iso)}
          </div>
        ))}
      </div>
    </Card>
  );
}

/** 2.1.0: the bar under "Your budget left" fills with what is left (it used to fill with what was used). */
function Bar2({ value, over, timeLeft }: { value: number; over: boolean; timeLeft: number | null }) {
  const v = over ? 1 : 1 - Math.max(0, Math.min(1, value));
  const tl = timeLeft === null ? null : Math.max(0, Math.min(1, timeLeft));
  return (
    // 3.6.9 (critique): the bar says what it shows: the part of the income that is left
    <div className="pace-track">
      <div className="bar" role="img" aria-label={t('{pct}% of your income left', { pct: Math.round(v * 100) })} title={t('{pct}% of your income left', { pct: Math.round(v * 100) })}>
        {/* Over budget: the whole bar turns red ("nothing left"), never a full dark bar that reads as "all left". */}
        <div className={`bar-fill ${over ? 'is-over' : ''}`} style={{ width: `${v * 100}%`, background: over ? COLORS.red : COLORS.accent }} />
      </div>
      {/* 4.2.0: a tick for the share of the month still to come. Money reaching past it = ahead of pace. */}
      {/* 5.5.4 (owner: "what is this white line?"): the tick says what it is */}
      {tl !== null && !over && (
        <>
          <span className="pace-now" style={{ insetInlineStart: `${tl * 100}%` }} aria-hidden="true" />
          <span className="pace-today" style={{ insetInlineStart: `${tl * 100}%`, ['--tl' as string]: tl }} aria-hidden="true">{t('Today')}</span>
        </>
      )}
    </div>
  );
}

/** One line of the top card's sum ("Spent − 11,900 EGP"); tapping it opens where that number comes from. */
function SumRow({ label, value, hint, onClick }: { label: string; value: string; hint?: string; onClick: () => void }) {
  return (
    <button type="button" className="sum-row" onClick={onClick}>
      <span className="mute">{label}</span>
      {hint && <span className="sum-hint">{hint}</span>}
      <span className="sum-value">{value}</span>
      <ChevronRight size={15} className="flip-rtl mute" aria-hidden="true" />
    </button>
  );
}

/** One round quick-action button with a pastel icon and its label underneath. */
function QuickAction({ icon: Icon, label, tone, onClick }: { icon: LucideIcon; label: string; tone: string; onClick: () => void }) {
  return (
    <button type="button" className="quick-action" onClick={onClick}>
      <span className={`qa-icon tone-${tone}`} aria-hidden="true">
        <Icon size={22} />
      </span>
      <span className="qa-label">{label}</span>
    </button>
  );
}

const GOAL_TONES = ['sky', 'lavender', 'mint', 'sand', 'coral', 'pink'];

/** Savings goals as pastel cards in a sideways row (Financy-style). Hidden when there are none. */
function GoalStrip() {
  const { data, fmt } = useApp();
  const goals = data?.goals ?? [];
  if (!goals.length) return null;
  return (
    <section className="goal-strip-wrap" aria-label={t('Savings goals')}>
      <SectionTitle trailing={<Link to="/savings" className="link">{t('See all')}</Link>}>{t('Savings goals')}</SectionTitle>
      <div className="goal-strip">
        {goals.map((g, i) => {
          const bal = g.balance ?? 0;
          const p = goalProgress(g, bal);
          return (
            <Link key={g.id} to={`/savings/${g.id}`} className={`goal-card tone-${GOAL_TONES[i % GOAL_TONES.length]}`}>
              <strong className="goal-name">{g.name}</strong>
              <span className="goal-amount">{fmt(bal)}</span>
              <span className="goal-of">{t('of {amount}', { amount: fmt(g.target) })}</span>
              <span className="goal-bar" aria-hidden="true">
                <span style={{ width: `${Math.round(p * 100)}%` }} />
              </span>
              <span className="goal-pct">{Math.round(p * 100)}%</span>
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
    <Card className="upcoming">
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
    </Card>
  );
}

/**
 * 4.0.0: all the money in the user's accounts (only once they have one). 4.2.0 rework: the total line heads a short
 * list of the accounts themselves (up to four), each opening its own page.
 */
function AccountsLine() {
  const { data, fmt } = useApp();
  const accounts = (data?.accounts ?? []).filter((a) => !a.archived);
  if (!accounts.length) return null;
  const total = accounts.reduce((sum, a) => sum + a.balance, 0);
  return (
    <section className="card accounts-card" aria-label={t('Accounts')}>
      <Link to="/accounts" className="accounts-line">
        <span className="grow">
          <strong className="accounts-title">{t('Total money')}</strong>
          <span className="tiny mute"> · {accounts.length === 1 ? t('1 account') : t('{n} accounts', { n: accounts.length })}</span>
        </span>
        <strong className={total < 0 ? 'is-over' : undefined}>{fmt(total)}</strong>
        <ChevronRight size={16} className="flip-rtl mute" aria-hidden="true" />
      </Link>
      {accounts.length > 1 &&
        accounts.slice(0, 4).map((a) => {
          const Icon = ACCOUNT_ICONS[a.kind] ?? Landmark;
          return (
            <Link key={a.id} to={`/accounts/${a.id}`} className="txn account-row">
              <span className="account-icon" aria-hidden="true">
                <Icon size={17} />
              </span>
              <span className="txn-main txn-title">{a.name}</span>
              <span className={`txn-amount ${a.balance < 0 ? 'is-over' : ''}`}>{fmt(a.balance)}</span>
            </Link>
          );
        })}
    </section>
  );
}
