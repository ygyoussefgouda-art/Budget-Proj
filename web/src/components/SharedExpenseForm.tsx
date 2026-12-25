/**
 * 3.0.0 groups: add or edit a shared expense. Who paid (you by default), how it's split (equally, by shares or
 * exact amounts) and between whom (everyone by default). The server checks the same rules.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { iso, splitShares, unassigned, WEEKDAYS, type GroupBill, type GroupDetail, type GroupExpense, type SplitMode } from '../domain/groups';
import { fmtMoney, parseMoney, plain } from '../domain/money';
import { t } from '../i18n';
import { shortDate, todayIso } from '../state';
import { useOverlay } from './Overlays';
import { Field, FormError, MoneyInput, SaveButton, Segmented } from './ui';

/**
 * 3.2.0 repeating shared bills use the same form:
 * - `repeating`: set up a new repeating bill; `bill`: change one (no date; "Repeats" instead; Pause).
 * - `due`: this month's (or week's) bill is due: the shared expense is filled in from the bill (the amount can
 *   still change: electricity) and saving it marks that date as added.
 */
export function SharedExpenseForm({
  g,
  edit,
  repeating,
  bill,
  due,
  onDone,
}: {
  g: GroupDetail;
  edit?: GroupExpense;
  repeating?: boolean;
  bill?: GroupBill;
  due?: { bill: GroupBill; date: string };
  onDone: (added?: { id: number; myShare: number }) => void;
}) {
  const qc = useQueryClient();
  const { confirm, toast } = useOverlay();
  const cur = g.group.currency;
  const isBill = !!repeating || !!bill;
  // Where the form starts from: the expense being edited, or a repeating bill.
  const from = bill ?? due?.bill;
  const seed = edit
    ? { amount: edit.amount, description: edit.description, paidBy: edit.paidBy, split: edit.split, members: edit.shares.map((s) => ({ memberId: s.memberId, weight: s.weight ?? undefined, share: s.share })) }
    : from
      ? { amount: from.amount, description: from.description, paidBy: from.paidBy, split: from.split, members: from.members }
      : null;
  // New expenses: only current members. An edit keeps anyone already in it (even if they've left since).
  const inExpense = new Set(seed ? [seed.paidBy, ...seed.members.map((s) => s.memberId)] : []);
  const people = g.members.filter((m) => (!m.former && m.status === 'active') || inExpense.has(m.id));
  const [amount, setAmount] = useState(seed ? plain(seed.amount) : '');
  const [description, setDescription] = useState(seed?.description ?? '');
  const [date, setDate] = useState(edit?.date ?? due?.date ?? todayIso());
  const [paidBy, setPaidBy] = useState(seed?.paidBy ?? g.me.memberId);
  const [mode, setMode] = useState<SplitMode>(seed?.split ?? 'equal');
  const [chosen, setChosen] = useState<Set<number>>(() => new Set(seed ? seed.members.map((s) => s.memberId) : people.filter((m) => !m.former).map((m) => m.id)));
  const [weights, setWeights] = useState<Record<number, string>>(() => Object.fromEntries(people.map((m) => [m.id, String(seed?.members.find((s) => s.memberId === m.id)?.weight ?? 1)])));
  const [exact, setExact] = useState<Record<number, string>>(() =>
    Object.fromEntries(people.map((m) => [m.id, seed?.split === 'exact' ? plain(seed.members.find((s) => s.memberId === m.id)?.share ?? 0) : ''])),
  );
  // Repeats: every month on a day, or every week on a weekday (new ones start on today's day / weekday)
  const now = new Date();
  const [every, setEvery] = useState<'month' | 'week'>(bill?.every ?? 'month');
  const [monthDay, setMonthDay] = useState(bill?.every === 'month' ? bill.day : now.getDate());
  const [weekday, setWeekday] = useState(bill?.every === 'week' ? bill.day : now.getDay());
  const [paused, setPaused] = useState(bill?.paused ?? false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Paid by / date stay folded on a new bill paid by me today; an edit (or anything else) shows them.
  const [details, setDetails] = useState(isBill || (!!seed && (seed.paidBy !== g.me.memberId || date !== todayIso())));
  const payer = people.find((m) => m.id === paidBy);
  const paidName = !payer || payer.isMe ? t('you') : payer.name;

  const total = parseMoney(amount) ?? 0;
  const list = people.filter((m) => chosen.has(m.id));
  const w = list.map((m) => Math.max(0, Math.round(Number(weights[m.id]) || 0)));
  const preview = mode === 'exact' ? list.map((m) => parseMoney(exact[m.id] || '0') ?? 0) : splitShares(total, mode === 'equal' ? list.map(() => 1) : w);
  const left = mode === 'exact' ? unassigned(total, preview) : 0;
  const toggle = (id: number) => setChosen((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id])));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (total <= 0) return setErr(t('Enter an amount greater than 0.'));
    if (list.length === 0) return setErr(t('Pick at least one person to split with.'));
    if (mode === 'shares' && w.some((x) => x < 1)) return setErr(t('Each person needs at least 1 share.'));
    if (mode === 'exact' && left !== 0) return setErr(t('The amounts must add up to the total.'));
    if (isBill && !description.trim()) return setErr(t('Give the bill a name, like Rent.'));
    setBusy(true);
    const members = list.map((m, i) => ({ memberId: m.id, ...(mode === 'shares' ? { weight: w[i] } : {}), ...(mode === 'exact' ? { share: preview[i] } : {}) }));
    const reloadGroup = () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['group', g.group.id] }),
        qc.invalidateQueries({ queryKey: ['groups'] }),
        qc.invalidateQueries({ queryKey: ['group-bills', g.group.id] }),
        qc.invalidateQueries({ queryKey: ['inbox'] }),
      ]);
    if (isBill) {
      const body = { amount: total, description: description.trim(), paidBy, split: mode, members, every, day: every === 'month' ? monthDay : weekday, paused };
      try {
        await api(bill ? `/groups/${g.group.id}/bills/${bill.id}` : `/groups/${g.group.id}/bills`, bill ? 'PUT' : 'POST', body);
        await reloadGroup();
        toast(bill ? t('Repeating bill saved.') : t('Repeating bill set up. Masrofy will ask when it’s due.'));
        onDone();
      } catch (x) {
        setErr((x as Error).message);
        setBusy(false);
      }
      return;
    }
    const body = { amount: total, description: description.trim(), date, paidBy, split: mode, members, ...(due ? { bill: { id: due.bill.id, date: due.date } } : {}) };
    try {
      const r = await api<{ id?: number }>(edit ? `/groups/${g.group.id}/expenses/${edit.id}` : `/groups/${g.group.id}/expenses`, edit ? 'PUT' : 'POST', body);
      await reloadGroup();
      toast(edit ? t('Shared expense saved.') : t('Shared expense added.'));
      const mine = list.findIndex((m) => m.id === g.me.memberId);
      onDone(!edit && r.id && mine >= 0 ? { id: r.id, myShare: preview[mine] ?? 0 } : undefined);
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
      if (due) void reloadGroup(); // someone else may have added or skipped it meanwhile
    }
  };

  const removeBill = async () => {
    if (!bill) return;
    const ok = await confirm(t('Remove {name}?', { name: iso(bill.description) }), t('It stops repeating. Times it was already added stay in the group.'), t('Remove'));
    if (!ok) return;
    try {
      await api(`/groups/${g.group.id}/bills/${bill.id}`, 'DELETE');
      await Promise.all([qc.invalidateQueries({ queryKey: ['group-bills', g.group.id] }), qc.invalidateQueries({ queryKey: ['inbox'] })]);
      toast(t('Repeating bill removed.'));
      onDone();
    } catch (x) {
      toast((x as Error).message);
    }
  };

  const remove = async () => {
    if (!edit) return;
    const ok = await confirm(t('Delete this shared expense?'), t('Everyone in {group} will see the balances change.', { group: g.group.name }), t('Delete'));
    if (!ok) return;
    try {
      await api(`/groups/${g.group.id}/expenses/${edit.id}`, 'DELETE');
      await Promise.all([qc.invalidateQueries({ queryKey: ['group', g.group.id] }), qc.invalidateQueries({ queryKey: ['groups'] })]);
      toast(t('Shared expense deleted.'));
      onDone();
    } catch (x) {
      toast((x as Error).message);
    }
  };

  return (
    <form className="form" onSubmit={submit}>
      {due && (
        <p className="small mute">
          {t('Due {date}. Change the amount if it’s different this time.', { date: shortDate(due.date) })}
        </p>
      )}
      <Field big label={t('Amount')}>
        <MoneyInput value={amount} onChange={setAmount} suffix={cur} autoFocus={!edit && !due && !bill} />
      </Field>
      <Field icon="note" label={isBill ? t('Name') : t('What for')}>
        <input
          className="input"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={200}
          placeholder={isBill ? t('Rent, internet, cleaner…') : t('Groceries, rent, dinner…')}
        />
      </Field>
      {/* 3.0.0 Phase E (critique): most bills are "paid by me, today": one line until you need to change it */}
      {isBill ? (
        <Field icon="person" label={t('Paid by')}>
          <select className="input" value={paidBy} onChange={(e) => setPaidBy(Number(e.target.value))}>
            {people.map((m) => (
              <option key={m.id} value={m.id}>
                {m.isMe ? t('You') : m.name}
              </option>
            ))}
          </select>
        </Field>
      ) : !details ? (
        <button type="button" className="paid-summary" onClick={() => setDetails(true)}>
          <span className="grow">
            {t('Paid by {name} · {date}', { name: paidName, date: date === todayIso() ? t('Today') : shortDate(date) })}
          </span>
          <span className="link-btn">{t('Change')}</span>
        </button>
      ) : (
      <div className="row gap split-meta">
        <Field icon="person" label={t('Paid by')}>
          <select className="input" value={paidBy} onChange={(e) => setPaidBy(Number(e.target.value))}>
            {people.map((m) => (
              <option key={m.id} value={m.id}>
                {m.isMe ? t('You') : m.name}
              </option>
            ))}
          </select>
        </Field>
        <Field icon="calendar" label={t('Date')}>
          <input className="input" type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </Field>
      </div>
      )}

      <div className="field">
        <span className="field-label">{t('Split')}</span>
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'equal', label: t('Equally') },
            { value: 'shares', label: t('By shares') },
            { value: 'exact', label: t('Exact amounts') },
          ]}
        />
      </div>
      {mode === 'shares' && <p className="tiny mute">{t('By shares: 2 shares pay twice as much as 1.')}</p>}
      <div className="split-list" role="group" aria-label={t('Split between')}>
        {people.map((m) => {
          const on = chosen.has(m.id);
          const i = list.findIndex((x) => x.id === m.id);
          return (
            <div key={m.id} className={`split-row ${on ? 'on' : ''}`}>
              <label className="split-who">
                <input type="checkbox" checked={on} onChange={() => toggle(m.id)} />
                <span>{m.isMe ? t('You') : m.name}</span>
              </label>
              {on && mode === 'shares' && (
                <input
                  className="input split-weight"
                  inputMode="numeric"
                  aria-label={t('Shares for {name}', { name: m.name })}
                  value={weights[m.id]}
                  onChange={(e) => setWeights({ ...weights, [m.id]: e.target.value.replace(/\D/g, '').slice(0, 3) })}
                />
              )}
              {on && mode === 'exact' ? (
                <div className="split-exact">
                  <MoneyInput value={exact[m.id]} onChange={(v) => setExact({ ...exact, [m.id]: v })} suffix={cur} label={t('Amount for {name}', { name: m.name })} />
                </div>
              ) : (
                on && <span className="split-share">{fmtMoney(preview[i] ?? 0, cur)}</span>
              )}
            </div>
          );
        })}
      </div>
      {mode === 'exact' && total > 0 && (
        <p className={`small ${left === 0 ? 'mute' : 'warn-text'}`}>
          {left === 0 ? t('Adds up to the total.') : left > 0 ? t('{amount} left to assign', { amount: fmtMoney(left, cur) }) : t('{amount} too much', { amount: fmtMoney(-left, cur) })}
        </p>
      )}
      {isBill && (
        <>
          <div className="field">
            <span className="field-label">{t('Repeats')}</span>
            <Segmented
              value={every}
              onChange={setEvery}
              options={[
                { value: 'month', label: t('Every month') },
                { value: 'week', label: t('Every week') },
              ]}
            />
          </div>
          {every === 'month' ? (
            <Field icon="calendar" label={t('On day')}>
              <select className="input" value={monthDay} onChange={(e) => setMonthDay(Number(e.target.value))}>
                {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <Field icon="calendar" label={t('On')}>
              <select className="input" value={weekday} onChange={(e) => setWeekday(Number(e.target.value))}>
                {WEEKDAYS.map((d, i) => (
                  <option key={d} value={i}>
                    {t(d)}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {every === 'month' && monthDay >= 29 && <p className="tiny mute">{t('In shorter months it’s due on the last day.')}</p>}
          <p className="tiny mute">{t('When it’s due, the group shows it with Add and Skip. Nothing is added by itself.')}</p>
          {bill && (
            <div className="toggle-row">
              <label className="grow small" htmlFor="bill-paused">
                {t('Paused')}
              </label>
              <input id="bill-paused" type="checkbox" className="switch" checked={paused} onChange={(e) => setPaused(e.target.checked)} />
            </div>
          )}
        </>
      )}
      <FormError text={err} />
      <SaveButton label={isBill ? (bill ? t('Save') : t('Set up repeating bill')) : edit ? t('Save') : t('Add shared expense')} busy={busy} />
      {bill?.canRemove && (
        <button type="button" className="btn text danger-text block" onClick={removeBill}>
          {t('Remove repeating bill')}
        </button>
      )}
      {edit && (
        <button type="button" className="btn text danger-text block" onClick={remove}>
          {t('Delete shared expense')}
        </button>
      )}
    </form>
  );
}
