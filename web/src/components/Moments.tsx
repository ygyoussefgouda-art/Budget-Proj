import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Coins } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api, saveWithConfirm } from '../api';
import { balances, periodRange, type GoalEntry } from '../domain/calc';
import { t } from '../i18n';
import { hapticPattern } from '../native';
import { monthLabel, shiftMonth, thisMonth, todayIso, shortDate, useApp } from '../state';
import { Sheet, useOverlay } from './Overlays';
import { alreadyDone as tutorialDone } from './Tutorial';
import { worthReviewing, yearToReview } from '../domain/yearReview';
import { fetchYearReview, YearReview, yearReviewKey } from './YearReview';

/**
 * 2.7.0 (owner's picks after "what would make the app feel nicer"): the few moments that earn more than a toast.
 * - A savings goal reaching its target: a one-time sheet ("Moment sheet"), once per goal, ever.
 * - A loan paid back in full: a success tap and a short note (it then folds into Loans → Settled).
 * - A new budget month: a one-time "How October went" sheet ("One-time sheet"), once per month.
 * Each is remembered per account on this device. Routine actions never get any of this.
 */
export function Moments() {
  return (
    <>
      <GoalAndLoanWatcher />
      <MonthWrapUp />
      <YearWrapUp />
    </>
  );
}

const seen = (key: string) => {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
};
const markSeen = (key: string) => {
  try {
    localStorage.setItem(key, '1');
  } catch {
    /* shown once for this visit anyway */
  }
};

interface Reached { id: number; name: string; amount: number; prevProgress: number }

/**
 * Watches goal balances and loan balances while the app is open. The first data only sets the baseline, so
 * opening the app never celebrates something that happened earlier; a goal or a debt has to cross the line
 * while you are here (a deposit from any screen, an edit, a repayment).
 */
function GoalAndLoanWatcher() {
  const { data, user, fmt } = useApp();
  const { toast } = useOverlay();
  const nav = useNavigate();
  const goalsBefore = useRef<Map<number, number> | null>(null);
  const owedBefore = useRef<Map<string, number> | null>(null);
  const [reached, setReached] = useState<Reached | null>(null);

  useEffect(() => {
    if (!data) return;
    const goalNow = new Map(data.goals.map((g) => [g.id, g.balance ?? 0]));
    const owedNow = new Map<string, number>();
    for (const borrowed of [true, false]) for (const p of balances(data.loans, borrowed)) owedNow.set(`${borrowed}:${p.name.toLowerCase()}`, p.owed);

    if (goalsBefore.current) {
      for (const g of data.goals) {
        const was = goalsBefore.current.get(g.id);
        const now = g.balance ?? 0;
        const key = `bm-goal-reached:${user.id}:${g.id}`;
        if (was !== undefined && g.target > 0 && was < g.target && now >= g.target && !seen(key)) {
          markSeen(key);
          hapticPattern('success');
          setReached({ id: g.id, name: g.name, amount: now, prevProgress: Math.max(0, Math.min(1, was / g.target)) });
          break;
        }
      }
    }
    if (owedBefore.current) {
      for (const [k, now] of owedNow) {
        const was = owedBefore.current.get(k);
        if (was !== undefined && was > 0 && now <= 0) {
          const name = data.loans.find((l) => `${l.borrowed}:${l.person.trim().toLowerCase()}` === k)?.person.trim() ?? '';
          hapticPattern('success');
          toast(k.startsWith('true') ? t('All paid back to {name}.', { name }) : t('{name} paid you back in full.', { name }));
          break;
        }
      }
    }
    goalsBefore.current = goalNow;
    owedBefore.current = owedNow;
  }, [data, user.id, toast]);

  const close = () => setReached(null);
  return (
    <Sheet open={!!reached} onClose={close} title={t('Goal reached')}>
      {reached && (
        <div className="moment">
          <GoalRing from={reached.prevProgress} />
          <p className="moment-figure">
            {t('You saved')}
            <span className="moment-amount">{fmt(reached.amount)}</span>
          </p>
          <p className="moment-sub">{t('for {name}', { name: reached.name })}</p>
          <p className="tiny mute">{t('Reached on {date}', { date: shortDate(todayIso()) })}</p>
          <div className="stack">
            <button type="button" className="btn primary block" data-autofocus onClick={close}>
              {t('Done')}
            </button>
            <button
              type="button"
              className="btn text block"
              onClick={() => {
                close();
                nav(`/savings/${reached.id}`);
              }}
            >
              {t('See the goal')}
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

/** The goal's ring closes from where it was to full, then the check draws in (static with reduced motion). */
function GoalRing({ from }: { from: number }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  return (
    <svg className="moment-ring" width="112" height="112" viewBox="0 0 112 112" aria-hidden="true" style={{ ['--ring-from' as string]: String(c * (1 - from)), ['--ring-len' as string]: String(c) }}>
      <circle cx="56" cy="56" r={r} className="moment-ring-track" />
      <circle cx="56" cy="56" r={r} className="moment-ring-fill" strokeDasharray={c} transform="rotate(-90 56 56)" />
      <path d="M38 57l12 12 24-26" className="moment-ring-check" pathLength={1} />
    </svg>
  );
}

interface MonthTotals { month: string; hasBudget: boolean; income: number; spent: number; saved: number; repaid: number }
interface Compare { categories: { categoryId: number; name: string; current: number; previous: number }[] }

/**
 * Once per budget month, on Home: how the month that just ended went. Not on a brand-new account (no budget
 * last month), never over the first-run tour or the permissions screen, and never again after it was shown.
 */
function MonthWrapUp() {
  const { user, startDay, fmt } = useApp();
  const { pathname } = useLocation();
  const current = thisMonth(startDay);
  const prev = shiftMonth(current, -1);
  const key = `bm-wrapup:${user.id}:${prev}`;
  const [done, setDone] = useState(() => seen(key));
  const [open, setOpen] = useState(false);
  const eligible = !done && pathname === '/' && tutorialDone(user.id);

  const year = useQuery({
    queryKey: ['reports', Number(prev.slice(0, 4))],
    queryFn: () => api<{ months: MonthTotals[] }>(`/reports/year?y=${prev.slice(0, 4)}`),
    enabled: eligible,
    // The offline copy may be from before the month ended: decide only from numbers fetched now.
    refetchOnMount: 'always',
  });
  const totals = year.data?.months.find((m) => m.month === prev);
  const worth = !!totals && totals.hasBudget && (totals.income > 0 || totals.spent > 0);
  const compare = useQuery({
    queryKey: ['reports-compare', prev],
    queryFn: () => api<Compare>(`/reports/compare?month=${prev}`),
    enabled: eligible && worth,
    refetchOnMount: 'always',
  });

  useEffect(() => {
    if (!eligible || !year.data || !year.isFetchedAfterMount || year.isFetching) return;
    if (!worth) {
      // Nothing to look back on (new account, or a month never budgeted): don't ask again for this month.
      markSeen(key);
      setDone(true);
      return;
    }
    if (!compare.data || !compare.isFetchedAfterMount || compare.isFetching) return;
    // 6.1.10: never over a form someone is typing in (it took their keys). It then waits for the next visit to Home.
    if (document.querySelector('.perm-page, [aria-modal="true"]')) return;
    markSeen(key);
    setDone(true);
    setOpen(true);
  }, [eligible, worth, year.data, year.isFetchedAfterMount, year.isFetching, compare.data, compare.isFetchedAfterMount, compare.isFetching, key, pathname]);

  if (!totals) return null;
  const left = totals.income - totals.spent - totals.saved - totals.repaid;
  const top = [...(compare.data?.categories ?? [])].filter((c) => c.current > 0).sort((a, b) => b.current - a.current)[0];
  const prevName = monthLabel(prev);

  return (
    <Sheet open={open} onClose={() => setOpen(false)} title={t('How {month} went', { month: prevName })}>
      {open && (
        <div className="wrapup">
          <p className={`moment-figure ${left < 0 ? 'is-over' : ''}`}>
            <span className="moment-amount">{fmt(Math.abs(left))}</span>
            {left >= 0 ? t('under budget') : t('over budget')}
          </p>
          <p className="moment-sub">
            {left >= 0 ? t('You spent less than came in. That money is still yours.') : t('More went out than came in. {month} starts with a fresh budget.', { month: monthLabel(current) })}
          </p>
          <dl className="wrapup-lines">
            <div>
              <dt>{t('Came in')}</dt>
              <dd>{fmt(totals.income)}</dd>
            </div>
            <div>
              <dt>{t('Spent')}</dt>
              <dd>{fmt(totals.spent)}</dd>
            </div>
            {totals.saved !== 0 && (
              <div>
                <dt>{t('Saved')}</dt>
                <dd>{fmt(totals.saved)}</dd>
              </div>
            )}
            {totals.repaid > 0 && (
              <div>
                <dt>{t('Paid back')}</dt>
                <dd>{fmt(totals.repaid)}</dd>
              </div>
            )}
          </dl>
          {top && <p className="small">{t('Most went to {name}: {amount}.', { name: top.name, amount: fmt(top.current) })}</p>}
          {left > 0 && <LeftoverToSavings left={left} month={prev} />}
          <button type="button" className="btn primary block" data-autofocus onClick={() => setOpen(false)}>
            {t('On to {month}', { month: monthLabel(current) })}
          </button>
        </div>
      )}
    </Sheet>
  );
}

/**
 * 4.2.0: what was left of last month can go into a savings goal with one tap. It is saved on the last day of
 * that month, so it counts as saved there (that month then ends at 0 left) and this month's numbers don't move.
 * Nothing happens unless the button is tapped; Undo takes it out again.
 */
function LeftoverToSavings({ left, month }: { left: number; month: string }) {
  const { data, startDay, fmt, refresh } = useApp();
  const { confirm, toast, toastAction } = useOverlay();
  const qc = useQueryClient();
  const goals = data?.goals ?? [];
  const open = goals.filter((g) => (g.balance ?? 0) < g.target);
  // Only goals still short of their target: a reached goal doesn't need more.
  const [goalId, setGoalId] = useState<number | null>(() => open[0]?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [doneIn, setDoneIn] = useState<string | null>(null);
  const goal = open.find((g) => g.id === goalId) ?? open[0];
  if (!goal && !doneIn) return null;
  if (doneIn) {
    return (
      <p className="leftover-done small" role="status">
        <Coins size={18} aria-hidden="true" /> {t('{amount} is now in {goal}.', { amount: fmt(left), goal: doneIn })}
      </p>
    );
  }
  const put = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const body = { date: periodRange(month, startDay).last, deposit: true, amount: left, note: t('Left over from {month}', { month: monthLabel(month) }) };
      const saved = await saveWithConfirm<GoalEntry>(`/goals/${goal.id}/entries`, 'POST', body, confirm);
      if (saved === false) return setBusy(false);
      hapticPattern('success');
      await refresh();
      await qc.invalidateQueries({ queryKey: ['reports'] });
      setDoneIn(goal.name);
      toastAction(t('Saved in {goal}', { goal: goal.name }), {
        label: t('Undo'),
        run: async () => {
          try {
            await api(`/goal-entries/${saved.id}`, 'DELETE');
            await refresh();
            setDoneIn(null);
            toast(t('Taken out again.'));
          } catch (x) {
            toast((x as Error).message);
          }
        },
      });
    } catch (x) {
      toast((x as Error).message);
    }
    setBusy(false);
  };
  return (
    <div className="leftover">
      <p className="small">{t('Put the {amount} that was left into savings?', { amount: fmt(left) })}</p>
      {open.length > 1 && (
        <div className="chips wrap" role="group" aria-label={t('Savings goal')}>
          {open.map((g) => (
            <button key={g.id} type="button" className={`chip ${g.id === goal.id ? 'on' : ''}`} aria-pressed={g.id === goal.id} onClick={() => setGoalId(g.id)}>
              {g.name}
            </button>
          ))}
        </div>
      )}
      <button type="button" className="btn tonal block" disabled={busy} onClick={() => void put()}>
        <Coins size={18} aria-hidden="true" /> {t('Put {amount} into {goal}', { amount: fmt(left), goal: goal.name })}
      </button>
    </div>
  );
}

/**
 * 4.0.0 (owner: "1 January only"): during January, once per device, the Year in review for the year that ended opens
 * by itself on Home. It waits for December's wrap-up (that one goes first; this opens on a later visit to Home) and
 * stays away when fewer than two months had anything in them. Reports → "Your {year} in review" opens it any time.
 */
function YearWrapUp() {
  const { user } = useApp();
  const { pathname } = useLocation();
  const year = yearToReview(todayIso());
  const key = `bm-year:${user.id}:${year}`;
  const [done, setDone] = useState(() => year === null || seen(key));
  const [open, setOpen] = useState(false);
  // Read on every render: once December's wrap-up was shown, the next visit to Home may open this.
  const decemberSeen = year !== null && seen(`bm-wrapup:${user.id}:${year}-12`);
  const eligible = !done && year !== null && pathname === '/' && tutorialDone(user.id) && decemberSeen;
  const review = useQuery({
    queryKey: yearReviewKey(year ?? 0),
    queryFn: () => fetchYearReview(year!),
    enabled: eligible,
    refetchOnMount: 'always',
  });

  useEffect(() => {
    if (!eligible || !review.data || !review.isFetchedAfterMount || review.isFetching) return;
    if (document.querySelector('.perm-page, [aria-modal="true"]')) return; // never over the permissions page or a sheet
    markSeen(key);
    setDone(true);
    if (worthReviewing(review.data)) setOpen(true);
  }, [eligible, review.data, review.isFetchedAfterMount, review.isFetching, key, pathname]);

  return open && year !== null ? <YearReview year={year} onClose={() => setOpen(false)} /> : null;
}
