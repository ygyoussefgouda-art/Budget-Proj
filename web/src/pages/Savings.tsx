import { ArrowDownLeft, ArrowLeft, ArrowUpRight, CalendarClock, Minus, Pencil, Plus, Trash2, TrendingUp } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, saveWithConfirm } from '../api';
import { AccountPicker, defaultAccountId, rememberAccount, useAccounts } from '../components/AccountPicker';
import { LineArea } from '../components/charts';
import { GoalTank } from '../components/GoalTank';
import { Sheet, useOverlay } from '../components/Overlays';
import { SwipeRow } from '../components/SwipeRow';
import { PaydayDue } from '../components/Payday';
import { AddRow } from '../components/Tank';
import { useUndoDelete } from '../components/useUndoDelete';
import {
  AddButton,
  Card,
  COLORS,
  DeleteButton,
  Empty,
  Field,
  FormError,
  HeroMoney,
  MotionList,
  IconButton,
  MoneyInput,
  PageHeader,
  PageSum,
  SaveButton,
  SectionTitle,
  Segmented,
  tint,
} from '../components/ui';
import { goalByDate, goalForecast, goalMonthly, goalProgress, monthsToGoal, netSaved, remaining, type Goal, type GoalEntry } from '../domain/calc';
import { parseMoney, plain, plainOrEmpty, wholeUnits } from '../domain/money';
import { locale, t } from '../i18n';
import { defaultDate, monthLabel, ordinal, shortDate, thisMonth, todayIso, useApp } from '../state';

function monthsText(m: number, monthly: string) {
  if (m === 0) return t('Goal reached');
  if (m < 0) return t('Set a monthly saving to see a date');
  return m === 1
    ? t('About 1 month at {amount} a month', { amount: monthly })
    : t('About {n} months at {amount} a month', { n: m, amount: monthly });
}

/**
 * 2.1.0: a goal shows one timeline. Once there are deposits with a real pace, the forecast below says when;
 * the "About N months at <plan> a month" line only shows before that (it disagreed with the forecast).
 */
function hasPace(g: Goal, balance: number, entries: GoalEntry[], startDay: number, planned: number) {
  const fc = goalForecast(g, balance, entries, thisMonth(startDay), planned, startDay);
  return !!fc && !fc.reached && fc.pace > 0;
}

/** "At this pace you'll reach Laptop in March 2027" + a "behind plan" hint, from the last 3 budget periods. */
function ForecastLines({ g, balance, planned, compact = false }: { g: Goal; balance: number; planned: number; compact?: boolean }) {
  const { data, fmt, startDay } = useApp();
  if (!data) return null;
  const fc = goalForecast(g, balance, data.goalEntries, thisMonth(startDay), planned, startDay);
  if (!fc || fc.reached) return null;
  return (
    <div className={`forecast small`}>
      <div className="row gap">
        <TrendingUp size={15} aria-hidden="true" style={{ color: COLORS.accent, flex: 'none' }} />
        <span>
          {fc.reach && compact
            ? t("You'll reach it in {month} at this pace", { month: monthLabel(fc.reach) })
            : fc.reach
            ? t("At this pace you'll reach {goal} in {month}", { goal: g.name, month: monthLabel(fc.reach) })
            : t('At this pace you won’t reach it: nothing saved lately.')}
        </span>
      </div>
      {!compact && fc.pace > 0 && (
        <div className="tiny mute">
          {fc.periods === 1
            ? t('Based on {amount} saved this month.', { amount: fmt(wholeUnits(fc.pace)) })
            : t('Based on {amount} a month, the average of the last {n} months.', { amount: fmt(wholeUnits(fc.pace)), n: fc.periods })}
        </div>
      )}
      {fc.behind && (
        <div className="behind" style={{ color: COLORS.highlight }}>
          {t('Behind plan: saving about {pace} a month, planned {planned}.', { pace: fmt(wholeUnits(Math.max(0, fc.pace))), planned: fmt(planned) })}
        </div>
      )}
    </div>
  );
}

/**
 * 4.1.5: a goal with a "reach it by" date says what to put in each month, and "On track" once the pace covers it.
 * Falling behind is said by the forecast's "Behind plan" line (its plan is this amount when no monthly is set).
 */
function ByDateLine({ g, balance }: { g: Goal; balance: number }) {
  const { data, fmt, startDay } = useApp();
  const now = thisMonth(startDay);
  const by = goalByDate(g, balance, now, startDay);
  if (!data || !by || remaining(g, balance) <= 0) return null;
  const date = shortDate(g.targetDate!);
  if (by.late) {
    return (
      <div className="by-date small" style={{ color: COLORS.highlight }}>
        <CalendarClock size={15} aria-hidden="true" />
        <span>{t('{date} has passed, {amount} still to go', { date, amount: fmt(by.perMonth) })}</span>
      </div>
    );
  }
  const fc = goalForecast(g, balance, data.goalEntries, now, by.perMonth, startDay);
  return (
    <div className="by-date small">
      <CalendarClock size={15} aria-hidden="true" style={{ color: COLORS.accent }} />
      <span>
        {by.months === 1
          ? t('By {date}: put {amount} in this month', { date, amount: fmt(by.perMonth) })
          : t('By {date}: put {amount} a month', { date, amount: fmt(by.perMonth) })}
        {fc && fc.pace >= by.perMonth && fc.pace > 0 && <strong style={{ color: COLORS.accent }}> · {t('On track')}</strong>}
      </span>
    </div>
  );
}

/** The monthly amount a goal is measured against: its own, else what its date needs, else a share of the plan. */
function plannedFor(g: Goal, goals: Goal[], savePlan: number, balance: number, startDay: number) {
  if (g.monthly > 0) return g.monthly;
  const by = goalByDate(g, balance, thisMonth(startDay), startDay);
  return by && !by.late ? by.perMonth : goalMonthly(g, goals, savePlan);
}


/**
 * 6.1.0 (owner's pick): every goal is a tall jar of the app's water, side by side, filled to the share saved. The picked
 * one is outlined and its details stand under the jars, with the two things you do most: put money in, take some out.
 */
export default function Savings() {
  const { data, summary, fmt, totals, month, startDay } = useApp();
  const nav = useNavigate();
  const [form, setForm] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [entry, setEntry] = useState<boolean | null>(null); // true = put money in, false = take out
  if (!data || !summary) return null;
  const g = data.goals.find((x) => x.id === picked) ?? data.goals[0];

  const details = (goal: Goal) => {
    const bal = goal.balance ?? 0;
    const monthly = plannedFor(goal, data.goals, data.budget.savePlan, bal, startDay);
    return (
      <section key={goal.id} className="jar-more" aria-label={goal.name}>
        <div className="row between">
          <h2 className="jar-more-name">{goal.name}</h2>
          <button type="button" className="btn tonal small" aria-label={t('Open {name}', { name: goal.name })} onClick={() => nav(`/savings/${goal.id}`)}>
            {t('Open goal')}
          </button>
        </div>
        <p className="jar-more-sum">{t('{a} of {b}', { a: fmt(bal), b: fmt(goal.target) })}</p>
        {!goal.targetDate && !hasPace(goal, bal, data.goalEntries, startDay, monthly) && (
          <p className="small mute">{monthsText(monthsToGoal(remaining(goal, bal), monthly), fmt(monthly))}</p>
        )}
        <ByDateLine g={goal} balance={bal} />
        <ForecastLines g={goal} balance={bal} planned={monthly} compact />
        <div className={bal > 0 ? 'grid2' : ''}>
          <button type="button" className={`btn primary ${bal > 0 ? '' : 'block'}`} onClick={() => setEntry(true)}>
            <Plus size={18} aria-hidden="true" /> {t('Put money in')}
          </button>
          {bal > 0 && (
            <button type="button" className="btn tonal" onClick={() => setEntry(false)}>
              <Minus size={18} aria-hidden="true" /> {t('Take out')}
            </button>
          )}
        </div>
      </section>
    );
  };

  return (
    <div className="page">
      <PageHeader title={t('Savings')} left={<IconButton icon={ArrowLeft} label={t('Back')} onClick={() => nav('/more')} flip />} />
      <PageSum
        label={t('Total savings')}
        value={totals.totalSavings}
        format={fmt}
        note={t('{amount} net saved in {month}', { amount: fmt(summary.netSaved), month: monthLabel(month) })}
      />
      <PaydayDue />
      {data.goals.length === 0 && <Empty text={t('No savings goals yet. Add one to start filling its jar.')} art="goal" />}
      {data.goals.length > 0 && (
        <MotionList className={`jars ${data.goals.length > 3 ? 'is-many' : ''}`}>
          {data.goals.map((x) => {
            const share = goalProgress(x, x.balance ?? 0);
            return (
              <button key={x.id} type="button" data-motion-key={x.id} className="jar" aria-pressed={x.id === g.id} onClick={() => setPicked(x.id)}>
                <span className="jar-n">{Math.floor(share * 100)}%</span>
                <GoalTank progress={share} />
                <span className="jar-name"><bdi>{x.name}</bdi></span>
              </button>
            );
          })}
        </MotionList>
      )}
      {g && details(g)}
      <AddRow label={t('Add a goal')} onClick={() => setForm(true)} />

      <SavedByMonth />

      <Sheet open={form} onClose={() => setForm(false)} title={t('New savings goal')}>
        {form && <GoalForm onDone={() => setForm(false)} />}
      </Sheet>
      <Sheet open={entry !== null && !!g} onClose={() => setEntry(null)} title={g?.name ?? ''}>
        {entry !== null && g && <GoalEntryForm goalId={g.id} deposit={entry} onDone={() => setEntry(null)} />}
      </Sheet>
    </div>
  );
}

/**
 * 4.2.0 rework: what went into savings each month of this year (deposits minus withdrawals, all goals), as twelve
 * small bars. Hidden while nothing was saved this year.
 */
function SavedByMonth() {
  const { data, fmt } = useApp();
  const year = todayIso().slice(0, 4);
  const sums = Array.from({ length: 12 }, () => 0);
  for (const e of data?.goalEntries ?? []) {
    if (!e.date.startsWith(year)) continue;
    sums[Number(e.date.slice(5, 7)) - 1] += e.deposit ? e.amount : -e.amount;
  }
  const max = Math.max(0, ...sums);
  if (max <= 0) return null;
  const nowMonth = Number(todayIso().slice(5, 7)) - 1;
  const name = (m: number, style: 'narrow' | 'long') => new Intl.DateTimeFormat(locale(), { month: style, timeZone: 'UTC' }).format(new Date(Date.UTC(Number(year), m, 1)));
  const total = sums.reduce((a, v) => a + Math.max(0, v), 0);
  return (
    <section className="saved-months" aria-label={t('Saved each month in {year}', { year })}>
      <div className="small mute">{t('Saved each month in {year}', { year })}</div>
      <div className="saved-bars" role="img" aria-label={t('{amount} saved in {year}', { amount: fmt(total), year })}>
        {sums.map((v, m) => (
          <div key={m} className={`saved-month ${v > 0 ? 'has' : ''} ${m === nowMonth ? 'now' : ''}`} title={`${name(m, 'long')}: ${fmt(v)}`}>
            <span className="saved-bar" style={{ height: `${v > 0 ? Math.max(6, (v / max) * 72) : 3}px` }} />
            <span aria-hidden="true">{name(m, 'narrow')}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function GoalDetail() {
  const { id } = useParams();
  const goalId = Number(id);
  const { data, fmt, month, startDay } = useApp();
  const nav = useNavigate();
  const [editGoal, setEditGoal] = useState(false);
  const [entryForm, setEntryForm] = useState<{ deposit: boolean; edit?: GoalEntry } | null>(null);
  const undoDelete = useUndoDelete();
  if (!data) return null;
  const g = data.goals.find((x) => x.id === goalId);
  if (!g) {
    return (
      <div className="page">
        <PageHeader title={t('Goal')} left={<IconButton icon={ArrowLeft} label={t('Back')} onClick={() => nav('/savings')} flip />} />
        <Empty text={t('This goal no longer exists.')} />
        <button type="button" className="btn tonal block" onClick={() => nav('/savings')}>
          {t('Back to Savings')}
        </button>
      </div>
    );
  }
  const bal = g.balance ?? 0;
  const rem = remaining(g, bal);
  const prog = goalProgress(g, bal);
  const monthly = plannedFor(g, data.goals, data.budget.savePlan, bal, startDay);
  const months = monthsToGoal(rem, monthly);
  const entries = data.goalEntries.filter((e) => e.goalId === goalId); // oldest first
  const points = [g.start];
  for (const e of entries) points.push(points[points.length - 1] + (e.deposit ? e.amount : -e.amount));

  const delGoal = async () => {
    if (await undoDelete(`/goals/${g.id}`, t('"{name}" deleted.', { name: g.name }))) nav('/savings');
  };
  // Deletes at once, with Undo in the toast.
  const delEntry = (e: GoalEntry) => undoDelete(`/goal-entries/${e.id}`);

  return (
    <div className="page">
      <PageHeader
        title={g.name}
        left={<IconButton icon={ArrowLeft} label={t('Back')} onClick={() => nav('/savings')} flip />}
        right={
          <div className="row gap">
            <IconButton icon={Pencil} label={t('Edit goal')} onClick={() => setEditGoal(true)} />
            <IconButton icon={Trash2} label={t('Delete goal')} onClick={delGoal} />
          </div>
        }
      />
      <Card className="hero">
        <div className="mute small">{t('{pct}% there', { pct: Math.round(prog * 100) })}</div>
        <div className="hero-value" style={{ color: COLORS.accent }}>
          <HeroMoney value={bal} format={fmt} />
        </div>
        <GoalTank progress={prog} className="is-wide" />
        <div className="tiny mute">{t('Target {a} · {b} remaining', { a: fmt(g.target), b: fmt(rem) })}</div>
        {!g.targetDate && !hasPace(g, bal, data.goalEntries, startDay, monthly) && <div className="tiny mute">{monthsText(months, fmt(monthly))}</div>}
        <ByDateLine g={g} balance={bal} />
        <div className="tiny mute">
          {t('{amount} net saved in {month}', { amount: fmt(netSaved(data.goalEntries, month, goalId, startDay)), month: monthLabel(month) })}
        </div>
        <ForecastLines g={g} balance={bal} planned={monthly} />
      </Card>

      <div className="grid2">
        <button className="btn primary pill-btn" onClick={() => setEntryForm({ deposit: true })}>
          <Plus size={18} /> {t('Deposit')}
        </button>
        <button className="btn outline pill-btn" onClick={() => setEntryForm({ deposit: false })}>
          <Minus size={18} /> {t('Withdraw')}
        </button>
      </div>

      {points.length > 1 && (
        <Card>
          <SectionTitle>{t('Progress over time')}</SectionTitle>
          <div className="chart-ltr">
            <LineArea points={points} max={Math.max(g.target, ...points)} color={COLORS.accent} />
          </div>
          <p className="tiny mute">{t('Each point is one deposit or withdrawal. The top of the chart is your target.')}</p>
        </Card>
      )}

      <SectionTitle trailing={<AddButton onClick={() => setEntryForm({ deposit: true })} title={t('Add a deposit or withdrawal')} />}>
        {t('History')}
      </SectionTitle>
      {entries.length === 0 && <Empty text={t('No deposits or withdrawals yet.')} />}
      <div className="list">
        {[...entries].reverse().map((e) => {
          const color = e.deposit ? COLORS.accent : COLORS.text; // same rule as everywhere: "+" green, "−" ink
          // Same arrows as Loans: money coming in ↙, going out ↗.
          const Icon = e.deposit ? ArrowDownLeft : ArrowUpRight;
          return (
            <SwipeRow key={e.id} className="list-item" onDelete={() => delEntry(e)} onEdit={() => setEntryForm({ deposit: e.deposit, edit: e })}>
              <button className="list-main" onClick={() => setEntryForm({ deposit: e.deposit, edit: e })}>
                <span className="avatar" style={{ background: tint(color, 14), color }}>
                  <Icon size={19} className="flip-rtl" />
                </span>
                <span className="grow">
                  <span className="txn-title">{e.deposit ? t('Deposit') : t('Withdrawal')}</span>
                  <span className="tiny mute block">
                    {shortDate(e.date)}
                    {e.note ? ` · ${e.note}` : ''}
                  </span>
                </span>
                <span className="txn-amount" style={{ color }}>
                  {fmt(e.amount, e.deposit ? '+' : '−')}
                </span>
              </button>
              <DeleteButton label={t('Delete entry')} onClick={() => delEntry(e)} />
            </SwipeRow>
          );
        })}
      </div>

      <Sheet open={editGoal} onClose={() => setEditGoal(false)} title={t('Edit goal')}>
        {editGoal && <GoalForm edit={g} onDone={() => setEditGoal(false)} />}
      </Sheet>
      <Sheet open={!!entryForm} onClose={() => setEntryForm(null)} title={entryForm?.edit ? t('Edit entry') : t('Add to savings')}>
        {entryForm && (
          <GoalEntryForm goalId={goalId} deposit={entryForm.deposit} edit={entryForm.edit} onDone={() => setEntryForm(null)} />
        )}
      </Sheet>
    </div>
  );
}

function GoalForm({ edit, onDone }: { edit?: Goal; onDone: () => void }) {
  const { refresh, user, startDay } = useApp();
  const [name, setName] = useState(edit?.name ?? '');
  const [target, setTarget] = useState(edit ? plain(edit.target) : '');
  const [start, setStart] = useState(edit ? plainOrEmpty(edit.start) : '');
  const [monthly, setMonthly] = useState(edit && edit.monthly > 0 ? plain(edit.monthly) : '');
  const [by, setBy] = useState(edit?.targetDate ?? '');
  const [ask, setAsk] = useState(!!edit?.askPayday);
  const canAsk = (parseMoney(monthly) ?? 0) > 0; // nothing to ask for without an amount
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const n = name.trim();
    const tg = parseMoney(target);
    const s = start.trim() === '' ? 0 : parseMoney(start);
    const m = monthly.trim() === '' ? 0 : parseMoney(monthly);
    if (!n) return setErr(t('Enter a goal name.'));
    if (tg === null || tg <= 0) return setErr(t('Enter a target amount greater than 0.'));
    if (s === null || m === null) return setErr(t('Check the amounts you entered.'));
    setBusy(true);
    try {
      const body = { name: n, target: tg, start: s, monthly: m, targetDate: by || null, askPayday: ask && m > 0 };
      await api(edit ? `/goals/${edit.id}` : '/goals', edit ? 'PUT' : 'POST', body);
      await refresh();
      onDone();
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="form">
      <Field big label={t('Target amount')}>
        <MoneyInput value={target} onChange={setTarget} suffix={user.currency} />
      </Field>
      <Field icon="saving" label={t('Saving for')}>
        <input className="input" value={name} autoFocus={!edit} onChange={(e) => setName(e.target.value)} maxLength={60} />
      </Field>
      <Field icon="saving" label={t('Already saved at the start')}>
        <MoneyInput value={start} onChange={setStart} suffix={user.currency} />
      </Field>
      <Field icon="calendar" label={t('Reach it by (optional)')} hint={t('Masrofy works out how much to put in each month.')}>
        <div className="row gap">
          <input type="date" className="input grow" value={by} min={edit?.targetDate && edit.targetDate < todayIso() ? undefined : todayIso()} onChange={(e) => setBy(e.target.value)} aria-label={t('Reach it by (optional)')} />
          {by && (
            <button type="button" className="btn text small" onClick={() => setBy('')}>
              {t('Clear')}
            </button>
          )}
        </div>
      </Field>
      <Field icon="saving" label={t('Planned per month (optional)')} hint={t('If empty, the goal gets an even share of your monthly saving plan.')}>
        <MoneyInput value={monthly} onChange={setMonthly} suffix={user.currency} />
      </Field>
      {canAsk && (
        <div className="toggle-row">
          <label className="grow" htmlFor="goal-payday">
            {t('Ask me on payday')}
            <span className="tiny mute block">{t('On the {day} of each month, Masrofy asks whether to put it in. One tap saves it.', { day: ordinal(startDay) })}</span>
          </label>
          <input id="goal-payday" type="checkbox" className="switch" checked={ask} onChange={(e) => setAsk(e.target.checked)} />
        </div>
      )}
      <FormError text={err} />
      <SaveButton label={t('Save')} busy={busy} />
    </form>
  );
}

function GoalEntryForm({ goalId, deposit: dep, edit, onDone }: { goalId: number; deposit: boolean; edit?: GoalEntry; onDone: () => void }) {
  const { month, refresh, user, startDay } = useApp();
  const { confirm } = useOverlay();
  const [deposit, setDeposit] = useState(edit?.deposit ?? dep);
  const [amount, setAmount] = useState(edit ? plain(edit.amount) : '');
  const [note, setNote] = useState(edit?.note ?? '');
  const [date, setDate] = useState(edit?.date ?? defaultDate(month, startDay));
  const accounts = useAccounts();
  const [account, setAccount] = useState<number | null>(() => (edit ? (edit.accountId ?? null) : defaultAccountId(user, accounts)));
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const v = parseMoney(amount);
    if (v === null || v <= 0) return setErr(t('Enter an amount greater than 0.'));
    setBusy(true);
    try {
      const body = { date, deposit, amount: v, note: note.trim(), accountId: account };
      const ok = await saveWithConfirm(edit ? `/goal-entries/${edit.id}` : `/goals/${goalId}/entries`, edit ? 'PUT' : 'POST', body, confirm);
      if (ok === false) return setBusy(false);
      if (!edit) rememberAccount(user, account);
      await refresh();
      onDone();
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="form">
      <Segmented
        value={deposit ? 'in' : 'out'}
        onChange={(v) => setDeposit(v === 'in')}
        options={[
          { value: 'in', label: t('Deposit') },
          { value: 'out', label: t('Withdrawal') },
        ]}
      />
      <Field big label={t('Amount')}>
        <MoneyInput value={amount} onChange={setAmount} suffix={user.currency} autoFocus={!edit} />
      </Field>
      <Field icon="note" label={t('Note (optional)')}>
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
      </Field>
      <AccountPicker value={account} onChange={setAccount} incoming={!deposit} />
      <Field icon="calendar" label={t('Date')}>
        <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required />
      </Field>
      <FormError text={err} />
      <SaveButton label={edit ? t('Save changes') : t('Save')} busy={busy} />
    </form>
  );
}
