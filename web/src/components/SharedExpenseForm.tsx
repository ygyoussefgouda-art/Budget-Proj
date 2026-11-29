/**
 * 3.0.0 groups: add or edit a shared expense. Who paid (you by default), how it's split (equally, by shares or
 * exact amounts) and between whom (everyone by default). The server checks the same rules.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { splitShares, unassigned, type GroupDetail, type GroupExpense, type SplitMode } from '../domain/groups';
import { fmtMoney, parseMoney, plain } from '../domain/money';
import { t } from '../i18n';
import { shortDate, todayIso } from '../state';
import { useOverlay } from './Overlays';
import { Field, FormError, MoneyInput, SaveButton, Segmented } from './ui';

export function SharedExpenseForm({ g, edit, onDone }: { g: GroupDetail; edit?: GroupExpense; onDone: (added?: { id: number; myShare: number }) => void }) {
  const qc = useQueryClient();
  const { confirm, toast } = useOverlay();
  const cur = g.group.currency;
  // New expenses: only current members. An edit keeps anyone already in it (even if they've left since).
  const inExpense = new Set(edit ? [edit.paidBy, ...edit.shares.map((s) => s.memberId)] : []);
  const people = g.members.filter((m) => (!m.former && m.status === 'active') || inExpense.has(m.id));
  const [amount, setAmount] = useState(edit ? plain(edit.amount) : '');
  const [description, setDescription] = useState(edit?.description ?? '');
  const [date, setDate] = useState(edit?.date ?? todayIso());
  const [paidBy, setPaidBy] = useState(edit?.paidBy ?? g.me.memberId);
  const [mode, setMode] = useState<SplitMode>(edit?.split ?? 'equal');
  const [chosen, setChosen] = useState<Set<number>>(() => new Set(edit ? edit.shares.map((s) => s.memberId) : people.filter((m) => !m.former).map((m) => m.id)));
  const [weights, setWeights] = useState<Record<number, string>>(() => Object.fromEntries(people.map((m) => [m.id, String(edit?.shares.find((s) => s.memberId === m.id)?.weight ?? 1)])));
  const [exact, setExact] = useState<Record<number, string>>(() =>
    Object.fromEntries(people.map((m) => [m.id, edit?.split === 'exact' ? plain(edit.shares.find((s) => s.memberId === m.id)?.share ?? 0) : ''])),
  );
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Paid by / date stay folded on a new bill paid by me today; an edit (or anything else) shows them.
  const [details, setDetails] = useState(!!edit && (edit.paidBy !== g.me.memberId || edit.date !== todayIso()));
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
    setBusy(true);
    const body = {
      amount: total,
      description: description.trim(),
      date,
      paidBy,
      split: mode,
      members: list.map((m, i) => ({ memberId: m.id, ...(mode === 'shares' ? { weight: w[i] } : {}), ...(mode === 'exact' ? { share: preview[i] } : {}) })),
    };
    try {
      const r = await api<{ id?: number }>(edit ? `/groups/${g.group.id}/expenses/${edit.id}` : `/groups/${g.group.id}/expenses`, edit ? 'PUT' : 'POST', body);
      await Promise.all([qc.invalidateQueries({ queryKey: ['group', g.group.id] }), qc.invalidateQueries({ queryKey: ['groups'] })]);
      toast(edit ? t('Shared expense saved.') : t('Shared expense added.'));
      const mine = list.findIndex((m) => m.id === g.me.memberId);
      onDone(!edit && r.id && mine >= 0 ? { id: r.id, myShare: preview[mine] ?? 0 } : undefined);
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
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
      <Field label={t('Amount')}>
        <MoneyInput value={amount} onChange={setAmount} suffix={cur} autoFocus={!edit} />
      </Field>
      <Field label={t('What for')}>
        <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} placeholder={t('Groceries, rent, dinner…')} />
      </Field>
      {/* 3.0.0 Phase E (critique): most bills are "paid by me, today": one line until you need to change it */}
      {!details ? (
        <button type="button" className="paid-summary" onClick={() => setDetails(true)}>
          <span className="grow">
            {t('Paid by {name} · {date}', { name: paidName, date: date === todayIso() ? t('Today') : shortDate(date) })}
          </span>
          <span className="link-btn">{t('Change')}</span>
        </button>
      ) : (
      <div className="row gap split-meta">
        <Field label={t('Paid by')}>
          <select className="input" value={paidBy} onChange={(e) => setPaidBy(Number(e.target.value))}>
            {people.map((m) => (
              <option key={m.id} value={m.id}>
                {m.isMe ? t('You') : m.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('Date')}>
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
      <FormError text={err} />
      <SaveButton label={edit ? t('Save') : t('Add shared expense')} busy={busy} />
      {edit && (
        <button type="button" className="btn text danger-text block" onClick={remove}>
          {t('Delete shared expense')}
        </button>
      )}
    </form>
  );
}
