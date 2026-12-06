import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  HandCoins,
  PiggyBank,
  TrendingUp,
  Undo2,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSeenAlerts } from '../alertsSeen';
import { alertLevel, budgetAlerts, rowBar, rowLeft, rowMet, rowNoPlan, rowStatus, rowUnplanned, type BudgetAlert, type BudgetRow, type Txn } from '../domain/calc';
import { wholeUnits } from '../domain/money';
import { t } from '../i18n';
import { useSlideOnChange } from '../motion';
import { fmtTime, monthLabel, periodLabel, shiftMonth, shortDate, useApp } from '../state';
import { CategoryIcon } from './CategoryIcon';
import { Bar, COLORS, Pill } from './ui';

export function MonthBar() {
  const { month, setMonth, startDay, dataMonth } = useApp();
  // 4.1.2: the page below slides in from the side the new month came from
  const ref = useRef<HTMLDivElement>(null);
  useSlideOnChange(ref, dataMonth);
  return (
    <div className="month-bar" ref={ref}>
      <button type="button" className="icon-btn" aria-label={t('Previous month')} onClick={() => setMonth(shiftMonth(month, -1))}>
        <ChevronLeft size={22} className="flip-rtl" />
      </button>
      <label className="month-pick">
        <CalendarDays size={17} className="mute" />
        <span className="month-pick-text">
          <span>{monthLabel(month)}</span>
          {startDay !== 1 && <span className="month-range">{periodLabel(month, startDay)}</span>}
        </span>
        <input
          type="month"
          value={month}
          aria-label={t('Pick a month')}
          onChange={(e) => e.target.value && setMonth(e.target.value)}
        />
      </label>
      <button type="button" className="icon-btn" aria-label={t('Next month')} onClick={() => setMonth(shiftMonth(month, 1))}>
        <ChevronRight size={22} className="flip-rtl" />
      </button>
    </div>
  );
}

export function BudgetRowTile({
  r,
  onClick,
  pace,
}: {
  r: BudgetRow;
  onClick?: () => void;
  /** 3.0.0 Phase B: where spending "should" be by today (marker) and how far over it's heading (0 = on track). */
  pace?: { expectedShare: number; overBy: number } | null;
}) {
  const { fmt, data } = useApp();
  const cat = r.catId === null ? undefined : data?.categories.find((c) => c.id === r.catId);
  // Spending rows: amber from 80% of the budget, red over it (same colours as the alert banner). A budget used
  // exactly (a bill paid in full) keeps the normal colour: nothing went wrong.
  const alert = alertLevel(r);
  const color =
    alert === 'over'
      ? COLORS.red
      : alert === 'warn'
        ? COLORS.amber
        : rowUnplanned(r) || rowNoPlan(r)
          ? COLORS.mute
          : r.isGoal && r.planned > 0 && !rowMet(r)
            ? COLORS.amber
            : COLORS.accent;
  const left = rowLeft(r);
  const body = (
    <>
      <div className="row between">
        <span className="row-name">
          {cat && (cat.icon || cat.color) && <CategoryIcon cat={cat} fallbackColor={COLORS.accent} size={15} />}
          {/* "Savings" / "Loan repayments" are built-in rows: translate; category names are the user's own */}
          <strong>{r.catId === null ? t(r.name) : r.name}</strong>
        </span>
        {/* 2.5.0 polish: a healthy row says so quietly; only the states that need attention get a pill */}
        {/* 3.0.0 Phase E (critique): "OK" next to "on pace to go over" said two opposite things; it now says the one that matters */}
        {rowStatus(r) === 'OK' && pace && pace.overBy > 0 ? (
          <Pill color={COLORS.amber}>{t('Heading over')}</Pill>
        ) : rowStatus(r) === 'OK' ? (
          <span className="status-quiet">{t('OK')}</span>
        ) : (
          <Pill color={color}>{t(rowStatus(r))}</Pill>
        )}
      </div>
      {pace ? (
        <div
          className="pace-bar"
          role="img"
          aria-label={t('{used}% used; by today an even pace would be {expected}%', {
            used: Math.round(rowBar(r) * 100),
            expected: Math.round(pace.expectedShare * 100),
          })}
          title={t('The line marks where you’d be today if you spent evenly through the month.')}
        >
          <Bar value={rowBar(r)} color={color} />
          <span className="pace-mark" style={{ insetInlineStart: `${Math.round(pace.expectedShare * 100)}%` }} aria-hidden="true" />
        </div>
      ) : (
        <Bar value={rowBar(r)} color={color} />
      )}
      {pace && pace.overBy > 0 && (
        <div className="pace-note tiny">
          <TrendingUp size={13} aria-hidden="true" /> {t('On pace to go over by about {amount}', { amount: fmt(wholeUnits(pace.overBy)) })}
        </div>
      )}
      {rowNoPlan(r) ? (
        // 3.6.9 (critique): spending without a budget is information, not "X over": say what was spent, offer a budget
        <div className="row between tiny">
          <span className="mute">{t('{amount} spent', { amount: fmt(r.actual) })}</span>
          {onClick && <span className="set-budget">{t('Set a budget')}</span>}
        </div>
      ) : (
        <div className="row between tiny">
          <span className="mute">
            {t('{a} of {b}', { a: fmt(r.actual), b: fmt(r.planned) })}
            {r.carried ? ` · ${t('{amount} carried over', { amount: fmt(r.carried) })}` : ''}
          </span>
          <span style={{ color: left >= 0 ? 'var(--mute)' : COLORS.red }}>
            {left >= 0 ? t('{amount} left', { amount: fmt(left) }) : t('{amount} over', { amount: fmt(-left) })}
          </span>
        </div>
      )}
    </>
  );
  return onClick ? (
    <button type="button" className="budget-row clickable" onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className="budget-row">{body}</div>
  );
}

/**
 * Banner on Home and Budget: categories that used 80% of their budget or more (red at 100%).
 * Hidden when everything is fine. 2.2.0: each line is a button that opens what caused it: that
 * category's expenses this month. "And N more" opens Budget, where every category is listed.
 * 2.2.1: alerts already read (tapped, "Mark as read", or seen on Budget) stop counting on the Budget tab and lose
 * their dot. 2.4.0 (owner, after the critique): reading never hides how serious it is: amber/red stay while the
 * category is close to or over its budget. `readOnView` (Budget): opening the page reads them all, but this
 * visit still shows which ones were new.
 */
export function BudgetAlerts({ rows, readOnView = false }: { rows: BudgetRow[]; readOnView?: boolean }) {
  const { fmt, user, month } = useApp();
  const nav = useNavigate();
  const { isSeen, markRead } = useSeenAlerts(user.id, month);
  const alerts = budgetAlerts(rows);
  const [newOnArrival] = useState(() => new Set(alerts.filter((a) => !isSeen(a)).map((a) => a.catId)));
  // On Budget: new = not read when the page opened (they are all read now). Elsewhere: not read yet.
  const isNew = (a: BudgetAlert) => (readOnView ? newOnArrival.has(a.catId) : !isSeen(a));
  useEffect(() => {
    if (readOnView && alerts.length) markRead(alerts);
  }, [readOnView, alerts, markRead]);
  if (!alerts.length) return null;
  const fresh = alerts.filter(isNew);
  // Worst first (budgetAlerts' order). The colour says how serious; the dot says what is new.
  const ordered = alerts;
  const red = alerts.some((a) => a.level !== 'warn');
  const tone = `${red ? 'is-red' : 'is-amber'}${fresh.length ? ' has-new' : ''}`;
  const color = red ? COLORS.red : COLORS.amber;
  return (
    <div className={`alert-banner ${tone}`} role="status">
      <AlertTriangle size={18} style={{ color, flex: 'none', marginTop: 2 }} aria-hidden="true" />
      <div className="grow">
        <div className="alert-head">
          <strong className="small">
            {alerts.length === 1 ? t('1 category needs a look') : t('{n} categories need a look', { n: alerts.length })}
          </strong>
          {fresh.length > 0 && !readOnView && (
            <button type="button" className="link-btn alert-read" onClick={() => markRead(alerts)}>
              {t('Mark as read')}
            </button>
          )}
        </div>
        <ul className="alert-list">
          {ordered.slice(0, 4).map((a) => {
            const unread = isNew(a);
            return (
              <li key={a.catId}>
                <button
                  type="button"
                  className={`alert-item ${unread ? 'is-new' : 'is-seen'}`}
                  style={{ color: a.level === 'warn' ? COLORS.amber : COLORS.red }}
                  onClick={() => {
                    markRead([a]);
                    nav(`/expenses?cat=${a.catId}`);
                  }}
                  aria-label={`${alertText(a, fmt)}${unread ? `, ${t('new')}` : ''}. ${t('See its expenses')}`}
                >
                  {unread && <span className="alert-dot" aria-hidden="true" />}
                  <span className="grow">
                    <AlertLine a={a} fmt={fmt} />
                  </span>
                  <ChevronRight size={16} className="flip-rtl" aria-hidden="true" />
                </button>
              </li>
            );
          })}
          {alerts.length > 4 && (
            <li>
              <button type="button" className="alert-item is-more" onClick={() => nav('/budget')}>
                <span className="grow">{t('and {n} more', { n: alerts.length - 4 })}</span>
                <ChevronRight size={16} className="flip-rtl" aria-hidden="true" />
              </button>
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}
/**
 * 2.5.0 polish: the category name is the user's own text (often English inside an Arabic sentence): shown inside
 * <bdi> so the colon stays on the right side of the name. An element, not FSI/PDI characters, so the text that
 * screen readers and searches see stays clean.
 */
function AlertLine({ a, fmt }: { a: BudgetAlert; fmt: (n: number) => string }) {
  const [before, after = ''] = alertText(a, fmt, '\u0000').split('\u0000');
  return (
    <>
      {before}
      <bdi>{a.name}</bdi>
      {after}
    </>
  );
}
function alertText(a: BudgetAlert, fmt: (n: number) => string, name = a.name) {
  return a.level === 'over'
    ? t('{name}: over budget by {amount}', { name, amount: fmt(a.over) })
    : t('{name}: {pct}% of the budget used', { name, pct: a.pct ?? 0 });
}

const TXN: Record<string, { icon: LucideIcon; color: string }> = {
  expense: { icon: ArrowUpRight, color: COLORS.red }, // not drawn: expenses use their category icon
  income: { icon: Wallet, color: COLORS.accent }, // 2.2.0: extra income
  deposit: { icon: PiggyBank, color: COLORS.blue },
  withdrawal: { icon: Undo2, color: COLORS.amber },
  borrow: { icon: ArrowDownLeft, color: COLORS.purple },
  received: { icon: ArrowDownLeft, color: COLORS.purple },
  repay: { icon: HandCoins, color: COLORS.accent }, // a debt getting smaller is good
  lend: { icon: ArrowUpRight, color: COLORS.purple },
};

/** Titles of savings/loan activity come from the server in English: rebuild them in the user's language. */
function txnText(x: Txn) {
  const name = (prefix: string, suffix = '') => x.title.slice(prefix.length, x.title.length - suffix.length);
  switch (x.kind) {
    case 'income':
      return { title: x.title === 'Extra income' ? t('Extra income') : x.title, sub: t('Extra income') };
    case 'deposit':
      return { title: t('Saved'), sub: x.sub };
    case 'withdrawal':
      return { title: t('Withdrawn'), sub: x.sub };
    case 'borrow':
      return { title: t('Borrowed from {name}', { name: name('Borrowed from ') }), sub: t('Loans') };
    case 'repay':
      return { title: t('Paid back {name}', { name: name('Paid back ') }), sub: t('Loans') };
    case 'lend':
      return { title: t('Lent to {name}', { name: name('Lent to ') }), sub: t('Loans') };
    case 'received':
      return { title: t('{name} paid me back', { name: name('', ' paid me back') }), sub: t('Loans') };
    default:
      return { title: x.title, sub: x.sub };
  }
}

export function TxnTile({ t: x }: { t: Txn }) {
  const { fmt, data } = useApp();
  const pos = x.amount > 0;
  const { icon: Icon, color } = TXN[x.kind] ?? TXN.expense;
  const text = txnText(x);
  // Expenses look the same as in the Expenses list: the category's own icon and colour (or its first letter).
  const cat = x.kind === 'expense' ? (data?.categories.find((c) => c.name === x.sub) ?? { name: x.sub }) : null;
  return (
    <div className="txn">
      {cat ? (
        <CategoryIcon cat={cat} fallbackColor={COLORS.text} />
      ) : (
        <span className="badge" style={{ background: color, borderRadius: '50%' }} aria-hidden="true">
          {/* on the brand colour (lime) the icon needs dark ink; other badges are dark enough for white */}
          <Icon size={19} color={color === COLORS.accent ? 'var(--on-accent)' : '#fff'} />
        </span>
      )}
      <div className="txn-main">
        <div className="txn-title">
          <bdi>{text.title}</bdi>
        </div>
        <div className="tiny mute">
          {text.sub} · {shortDate(x.date)}
          {x.time ? ` · ${fmtTime(x.time)}` : ''}
        </div>
      </div>
      {/* Spending is ordinary, so it's ink, not alarm red; money coming in is green */}
      <span className="txn-amount" style={{ color: pos ? COLORS.accent : COLORS.text }}>
        {pos ? '+' : '−'}
        {fmt(Math.abs(x.amount))}
      </span>
    </div>
  );
}
