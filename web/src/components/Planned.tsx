import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';
import { monthOf, type PlannedItem } from '../domain/calc';
import { fmtMoney, ltr, parseMoney, plain } from '../domain/money';
import { planSteps } from '../domain/plans';
import { t } from '../i18n';
import { addToCalendar, isNative } from '../native';
import { syncPlannedNotes } from '../notify';
import { readLock } from '../pin';
import { dayMonth, monthLabel, shortDate, thisMonth, todayIso, useApp } from '../state';
import { AccountPicker } from './AccountPicker';
import { GoalTank } from './GoalTank';
import { DayMark, groupByDay } from './Ledger';
import { Sheet, useOverlay } from './Overlays';
import { AddRow } from './Tank';
import { brief } from './WeekGlasses';
import { Card, DeleteButton, Empty, Field, FormError, MoneyInput, OtherMonth, PageSum, SaveButton, SectionTitle } from './ui';

/**
 * 3.11.0 planned expenses: saved ahead for a later day (from Add expense with a future date). On the day the app
 * asks how it went: Add (with the real amount) or Didn't happen. The Android app can also put it in the phone's
 * calendar and sends a note that morning.
 */

export const plannedKey = ['planned'] as const;
export const usePlanned = (enabled = true) =>
  useQuery({ queryKey: plannedKey, queryFn: () => api<{ planned: PlannedItem[] }>('/planned'), enabled, staleTime: 60_000 });

/** The day after `iso` ('YYYY-MM-DD'). */
export const dayAfter = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
};

/** What goes into the phone's calendar for a plan. */
export function calendarEvent(p: { date: string; amount: number; description: string }, name: string, currency: string) {
  return {
    date: p.date,
    title: t('Masrofy: {name} · {amount}', { name, amount: fmtMoney(p.amount, currency) }),
    notes: t('Planned in Masrofy. On the day, Masrofy asks you how it went.'),
  };
}

/** Android app: keeps one notification per upcoming plan (09:00 on its day), in step with the list. */
export function usePlannedNotes() {
  const { user, catName } = useApp();
  const list = usePlanned(isNative());
  const plans = list.data?.planned;
  useEffect(() => {
    if (!plans) return;
    void syncPlannedNotes(user.id, plans, { fmt: (m) => fmtMoney(m, user.currency), catName, locked: !!readLock(user.id) });
  }, [plans, user.id, user.currency, catName]);
}

/** "Planned for today": one row per plan whose day has come, with Didn't happen / Add (the real amount). `title` is for
 * the Planned page, which already says "Planned" at the top. */
export function PlannedDue({ title }: { title?: string }) {
  const { data, fmt, catName, refresh, user } = useApp();
  const { toast } = useOverlay();
  const qc = useQueryClient();
  const [open, setOpen] = useState<number | null>(null);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const due = data?.plannedDue ?? [];
  if (!due.length) return null;

  const done = async () => {
    await refresh();
    await qc.invalidateQueries({ queryKey: plannedKey });
    await qc.invalidateQueries({ queryKey: ['expenses'] });
  };
  const skip = async (p: PlannedItem) => {
    setBusy(true);
    try {
      await api(`/planned/${p.id}/skip`, 'POST');
      toast(t('Okay, nothing was added.'));
    } catch (e) {
      toast((e as Error).message);
    }
    await done();
    setBusy(false);
  };
  const add = async (e: FormEvent, p: PlannedItem) => {
    e.preventDefault();
    const minor = parseMoney(amount);
    if (!minor || minor <= 0) return toast(t('Enter an amount greater than 0.'));
    setBusy(true);
    try {
      await api(`/planned/${p.id}/add`, 'POST', { amount: minor });
      toast(t('Added to your expenses.'));
      setOpen(null);
    } catch (x) {
      toast((x as Error).message);
    }
    await done();
    setBusy(false);
  };

  return (
    <Card className="due-card">
      <SectionTitle trailing={<span className="pill is-quiet">{due.length === 1 ? t('1 to answer') : t('{n} to answer', { n: due.length })}</span>}>
        {title ?? t('Planned')}
      </SectionTitle>
      {due.map((p) => {
        const name = p.description || catName(p.categoryId);
        const today = p.date === todayIso();
        return (
          <div key={p.id} className="planned-row">
            <div className="due-row">
              <span className="avatar" aria-hidden="true">
                <CalendarClock size={18} />
              </span>
              <span className="grow due-text">
                <span className="txn-title">{name}</span>
                <span className="tiny mute block">
                  {(today ? t('Today') : shortDate(p.date)) + ' · ' + t('planned {amount}', { amount: fmt(p.amount) })}
                </span>
              </span>
              {open !== p.id && (
                <span className="due-actions">
                  <button type="button" className="btn text small" disabled={busy} aria-label={t("{name} didn't happen", { name })} onClick={() => skip(p)}>
                    {t("Didn't happen")}
                  </button>
                  <button
                    type="button"
                    className="add-btn"
                    disabled={busy}
                    aria-label={t('Add {name} on {date}', { name, date: shortDate(p.date) })}
                    onClick={() => (setOpen(p.id), setAmount(plain(p.amount)))}
                  >
                    <Plus size={16} />
                    <span>{t('Add')}</span>
                  </button>
                </span>
              )}
            </div>
            {open === p.id && (
              <form className="planned-answer" onSubmit={(e) => add(e, p)}>
                <MoneyInput value={amount} onChange={setAmount} suffix={user.currency} label={t('How much did you spend?')} autoFocus calc />
                <div className="planned-answer-actions">
                  <button type="button" className="btn text small" onClick={() => setOpen(null)}>
                    {t('Cancel')}
                  </button>
                  <button type="submit" className="btn primary small" disabled={busy}>
                    {t('Add expense')}
                  </button>
                </div>
              </form>
            )}
          </div>
        );
      })}
    </Card>
  );
}

/**
 * Upcoming plans (not due yet), by month, in a ledger; each one opens to change or cancel. 6.1.0 (owner's pick): over
 * them, what will be left of this month once they are paid, dropping glass by glass.
 */
export function PlannedList({ onPlan }: { onPlan: () => void }) {
  const { fmt, catName, refresh, summary, month, setMonth, startDay } = useApp();
  const { confirm, toast } = useOverlay();
  const qc = useQueryClient();
  const list = usePlanned();
  const [edit, setEdit] = useState<PlannedItem | null>(null);
  const today = todayIso();
  const upcoming = (list.data?.planned ?? []).filter((p) => p.date > today).sort((a, b) => a.date.localeCompare(b.date));
  if (list.isLoading) return <div className="spinner small" role="status" aria-label={t('Loading')} />;
  if (list.isError) return <p className="form-error">{(list.error as Error).message}</p>;
  if (!upcoming.length) {
    return (
      <>
        <Empty text={t('Nothing planned. Plan an expense for a later day, and on that day Masrofy asks how much you really spent.')} art="receipt" />
        <AddRow label={t('Plan an expense')} onClick={onPlan} />
      </>
    );
  }

  const now = thisMonth(startDay);
  const soon = upcoming.filter((p) => monthOf(p.date, startDay) === now);
  const planned = soon.reduce((s, p) => s + p.amount, 0);
  const current = month === now;
  const left = current && summary && summary.income > 0 ? summary.moneyLeft : null;
  const steps = left === null || !soon.length ? [] : [{ date: today, left }, ...planSteps(left, soon)];
  const months = [...new Set(upcoming.map((p) => monthOf(p.date, startDay)))];

  const cancel = async (p: PlannedItem) => {
    const name = p.description || catName(p.categoryId);
    if (!(await confirm(t('Cancel "{name}"?', { name }), t('If you put it in your phone calendar, delete it there too.')))) return;
    try {
      await api(`/planned/${p.id}`, 'DELETE');
      await qc.invalidateQueries({ queryKey: plannedKey });
      await refresh();
    } catch (e) {
      toast((e as Error).message);
    }
  };

  return (
    <>
      {steps.length > 0 ? (
        <>
          <PageSum
            label={t('Left after what you planned')}
            value={left! - planned}
            format={fmt}
            note={left! >= 0 ? t('{a} left today, {b} planned this month', { a: fmt(left!), b: fmt(planned) }) : t('{a} over today, {b} planned this month', { a: fmt(-left!), b: fmt(planned) })}
          />
          {/* Nothing left to drop from: the words above say it, empty glasses wouldn't */}
          {left! > 0 && <div className={`jars is-low ${steps.length > 5 ? 'is-many' : ''}`} role="list">
            {steps.map((s) => (
              <div key={s.date} className={`jar ${s.left < 0 ? 'is-over' : ''}`} role="listitem">
                <span className="jar-n">{s.left < 0 ? ltr(`−${brief(-s.left)}`) : brief(s.left)}</span>
                <GoalTank progress={(s.left / left!) * 0.92} />
                <span className="jar-name">{s.date === today ? t('Today') : dayMonth(s.date)}</span>
              </div>
            ))}
          </div>}
        </>
      ) : (
        <PageSum label={t('Coming up')} value={upcoming.reduce((s, p) => s + p.amount, 0)} format={fmt} />
      )}
      {!current && <OtherMonth month={monthLabel(month)} onBack={() => setMonth(now)} />}
      <div className="planned-list">
        {months.map((m) => (
          <section key={m} aria-label={m === now ? t('This month') : monthLabel(m)}>
            <SectionTitle>{m === now ? t('This month') : monthLabel(m)}</SectionTitle>
            <div className="ledger">
              {groupByDay(upcoming.filter((p) => monthOf(p.date, startDay) === m)).map(([day, plans]) => (
                <div key={day} className="ledger-day">
                  <h3 className="day-mark">
                    <DayMark iso={day} withMonth={startDay !== 1} />
                  </h3>
                  <div className="list">
                    {plans.map((p) => {
                      const cat = catName(p.categoryId);
                      const name = p.description || cat;
                      return (
                        <div key={p.id} className="list-item">
                          <button type="button" className="list-main" onClick={() => setEdit(p)}>
                            <span className="grow">
                              <span className="txn-title">{name}</span>
                              {p.description && <span className="tiny mute block">{cat}</span>}
                            </span>
                            <span className="txn-amount">{fmt(p.amount)}</span>
                          </button>
                          <DeleteButton label={t('Cancel {name}', { name })} onClick={() => cancel(p)} />
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
      <AddRow label={t('Plan an expense')} onClick={onPlan} />
      <p className="tiny mute">{t('On the day, Masrofy asks how much you really spent.')}</p>
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={t('Planned expense')}>
        {edit && <PlannedForm key={edit.id} plan={edit} onDone={() => setEdit(null)} />}
      </Sheet>
    </>
  );
}

/** Change an upcoming plan: amount, category, note, day (always after today). */
function PlannedForm({ plan, onDone }: { plan: PlannedItem; onDone: () => void }) {
  const { data, user, refresh } = useApp();
  const qc = useQueryClient();
  const cats = data?.categories ?? [];
  const [amount, setAmount] = useState(plain(plan.amount));
  const [catId, setCatId] = useState(plan.categoryId);
  const [desc, setDesc] = useState(plan.description);
  const [date, setDate] = useState(plan.date);
  const [account, setAccount] = useState<number | null>(plan.accountId ?? null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const min = dayAfter(todayIso());

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const minor = parseMoney(amount);
    if (!minor || minor <= 0) return setErr(t('Enter an amount greater than 0.'));
    if (!date || date < min) return setErr(t('Pick a day after today to plan an expense.'));
    setBusy(true);
    try {
      await api(`/planned/${plan.id}`, 'PUT', { date, categoryId: catId, amount: minor, description: desc.trim(), accountId: account });
      await qc.invalidateQueries({ queryKey: plannedKey });
      await refresh();
      onDone();
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };

  return (
    <form className="form" onSubmit={submit}>
      <Field big label={t('Amount')}>
        <MoneyInput value={amount} onChange={setAmount} suffix={user.currency} calc />
      </Field>
      <Field icon="category" label={t('Category')}>
        <select className="input" value={catId} onChange={(e) => setCatId(Number(e.target.value))}>
          {cats.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <Field icon="note" label={t('What for? (optional)')}>
        <input className="input" value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={200} />
      </Field>
      <AccountPicker value={account} onChange={setAccount} />
      <Field icon="calendar" label={t('Day')} hint={t('If you put it in your phone calendar, move it there too.')}>
        <input type="date" className="input" min={min} value={date} onChange={(e) => setDate(e.target.value)} required />
      </Field>
      <FormError text={err} />
      <SaveButton label={t('Save changes')} busy={busy} />
    </form>
  );
}

/** After planning: hand it to the phone's calendar (Android app with the switch on). */
export async function planToCalendar(p: PlannedItem, name: string, currency: string) {
  return addToCalendar(calendarEvent(p, name, currency));
}
