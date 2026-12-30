import {
  AlertTriangle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSeenAlerts } from '../alertsSeen';
import { budgetAlerts, type BudgetAlert, type BudgetRow, type Txn } from '../domain/calc';
import { t } from '../i18n';
import { useSlideOnChange } from '../motion';
import { fmtTime, monthLabel, periodLabel, shiftMonth, useApp } from '../state';
import { CatMark } from './CategoryIcon';
import { COLORS } from './ui';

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
        <CalendarDays size={18} className="mute" />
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

/**
 * Banner on Home (Budget had it too until 6.0.0; its tanks say the same): categories that used 80% of their budget or more (red at 100%).
 * Hidden when everything is fine. 2.2.0: each line is a button that opens what caused it: that
 * category's expenses this month. "And N more" opens Budget, where every category is listed.
 * 2.2.1: alerts already read (tapped, "Mark as read", or seen on Budget) stop counting on the Budget tab and lose
 * their dot. 2.4.0 (owner, after the critique): reading never hides how serious it is: amber/red stay while the
 * category is close to or over its budget.
 */
export function BudgetAlerts({ rows }: { rows: BudgetRow[] }) {
  const { fmt, user, month } = useApp();
  const nav = useNavigate();
  const { isSeen, markRead } = useSeenAlerts(user.id, month);
  const alerts = budgetAlerts(rows);
  const isNew = (a: BudgetAlert) => !isSeen(a);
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
          {fresh.length > 0 && (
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

/** The dot's colour for everything that isn't an expense (those take their category's colour). */
const TXN: Record<string, string> = {
  income: COLORS.accent, // 2.2.0: extra income
  deposit: COLORS.blue,
  withdrawal: COLORS.amber,
  borrow: COLORS.purple,
  received: COLORS.purple,
  repay: COLORS.accent, // a debt getting smaller is good
  lend: COLORS.purple,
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
      return { title: t('Taken out of savings'), sub: x.sub };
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

/** One line of Home's ledger. The day stands in the margin, so the row only says what, from where and how much. */
export function TxnTile({ t: x }: { t: Txn }) {
  const { fmt, data } = useApp();
  const pos = x.amount > 0;
  const text = txnText(x);
  return (
    <div className="txn">
      <div className="txn-main">
        <div className="txn-title">
          <bdi>{text.title}</bdi>
        </div>
        <div className="tiny mute">
          {x.kind === 'expense' ? (
            <CatMark cat={data?.categories.find((c) => c.name === x.sub) ?? { name: x.sub }} />
          ) : (
            <i className="cat-dot" style={{ background: TXN[x.kind] ?? COLORS.accent }} aria-hidden="true" />
          )}
          {text.sub}
          {x.time ? ` · ${fmtTime(x.time)}` : ''}
        </div>
      </div>
      {/* Spending is ordinary, so it's ink, not alarm red; money coming in is green */}
      <span className="txn-amount" style={{ color: pos ? COLORS.accent : COLORS.text }}>
        {fmt(Math.abs(x.amount), pos ? '+' : '−')}
      </span>
    </div>
  );
}
