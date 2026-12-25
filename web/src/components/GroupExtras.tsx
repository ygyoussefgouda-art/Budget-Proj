/**
 * 3.0.0 Phase D: the group page's extra sheets: settle up (fewest payments, "Mark as paid" with a wallet note),
 * "add your share to your budget?" (owner's decision: ask each time) and the activity log.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { iso, settleUp, type GroupDetail } from '../domain/groups';
import { fmtMoney, parseMoney, plain } from '../domain/money';
import { t } from '../i18n';
import { hapticPattern } from '../native';
import { shortDate, todayIso, useApp } from '../state';
import { useOverlay } from './Overlays';
import { Empty, Field, FormError, MoneyInput, SaveButton } from './ui';

const WALLETS = ['InstaPay', 'Vodafone Cash', 'Cash'];

/** The fewest payments that clear every balance, each one "Mark as paid" for the two people in it. */
export function SettleUp({ g, onDone }: { g: GroupDetail; onDone: () => void }) {
  const [paying, setPaying] = useState<{ from: number; to: number; amount: number } | null>(null);
  const cur = g.group.currency;
  const name = (id: number) => {
    const m = g.members.find((x) => x.id === id);
    return !m ? '?' : m.isMe ? t('You') : iso(m.name);
  };
  const plan = settleUp(g.members.map((m) => ({ id: m.id, balance: m.balance })));
  // A payment already marked and waiting for confirmation isn't offered again.
  const waiting = (from: number, to: number) => g.settlements.some((s) => !s.confirmed && s.from === from && s.to === to);
  if (paying) return <PaymentForm g={g} pay={paying} onDone={onDone} onBack={() => setPaying(null)} name={name} />;
  return (
    <div className="form">
      {plan.length === 0 && <Empty text={t('Everyone is square. Nothing to settle.')} />}
      {plan.map((p) => {
        const mine = p.from === g.me.memberId || p.to === g.me.memberId;
        return (
          <div key={`${p.from}-${p.to}`} className="settle-row">
            <span className="grow">
              <strong>{name(p.from)}</strong> <ArrowRight size={14} className="flip-rtl" aria-label={t('pays')} /> <strong>{name(p.to)}</strong>
              <span className="tiny mute block">{p.from === g.me.memberId ? t('You pay this') : p.to === g.me.memberId ? t('You get this') : t('Between them')}</span>
            </span>
            <strong className="txn-amount">{fmtMoney(p.amount, cur)}</strong>
            {mine && g.me.status === 'active' && waiting(p.from, p.to) ? (
              <span className="tiny mute">{t('Waiting to be confirmed')}</span>
            ) : (
              mine &&
              g.me.status === 'active' && (
                <button type="button" className="btn small tonal" onClick={() => setPaying(p)}>
                  {p.to === g.me.memberId ? t('I got it') : t('Mark as paid')}
                </button>
              )
            )}
          </div>
        );
      })}
      {plan.length > 0 && (
        <p className="tiny mute">
          {t('Pay outside Masrofy (InstaPay, Vodafone Cash, cash), then mark it here. It counts once the person paid confirms it arrived.')}
        </p>
      )}
    </div>
  );
}

function PaymentForm({ g, pay, onDone, onBack, name }: { g: GroupDetail; pay: { from: number; to: number; amount: number }; onDone: () => void; onBack: () => void; name: (id: number) => string }) {
  const qc = useQueryClient();
  const { toast } = useOverlay();
  const [amount, setAmount] = useState(plain(pay.amount));
  const [note, setNote] = useState('InstaPay');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v = parseMoney(amount);
    if (v === null || v <= 0) return setErr(t('Enter an amount greater than 0.'));
    setBusy(true);
    try {
      const r = await api<{ allSettled: boolean; confirmed: boolean }>(`/groups/${g.group.id}/settlements`, 'POST', { from: pay.from, to: pay.to, amount: v, date: todayIso(), note: note.trim() });
      await Promise.all([qc.invalidateQueries({ queryKey: ['group', g.group.id] }), qc.invalidateQueries({ queryKey: ['groups'] })]);
      // 2.7.0 moments: everyone square is worth a small celebration.
      if (r.allSettled) {
        hapticPattern('success');
        toast(t('All settled in {group}.', { group: g.group.name }));
      } else if (!r.confirmed) {
        // Two-step (owner's choice): it counts once the person paid confirms.
        toast(t('Marked as paid. {name} will be asked to confirm it arrived.', { name: name(pay.to) }));
      } else toast(t('Payment recorded.'));
      onDone();
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };
  return (
    <form className="form" onSubmit={submit}>
      <p className="small">{t('{from} paid {to}', { from: name(pay.from), to: name(pay.to) })}</p>
      <Field big label={t('Amount')}>
        <MoneyInput value={amount} onChange={setAmount} suffix={g.group.currency} />
      </Field>
      <Field icon="note" label={t('How (optional)')}>
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={100} />
      </Field>
      <div className="chips wrap wallet-chips">
        {WALLETS.map((w) => (
          <button key={w} type="button" className={`chip ${note === w ? 'on' : ''}`} aria-pressed={note === w} onClick={() => setNote(w)}>
            {w === 'Cash' ? t('Cash') : w}
          </button>
        ))}
      </div>
      <FormError text={err} />
      <SaveButton label={pay.to === g.me.memberId ? t('I got it') : t('Mark as paid')} busy={busy} />
      <button type="button" className="btn text block" onClick={onBack}>
        {t('Back')}
      </button>
    </form>
  );
}

/** "Add your 85 EGP share to your budget?" with a category (default "Shared"). */
export function AddShareToBudget({ groupId, expenseId, share, currency, onDone }: { groupId: number; expenseId: number; share: number; currency: string; onDone: () => void }) {
  const { data, month, refresh } = useApp();
  const qc = useQueryClient();
  const { toast } = useOverlay();
  const cats = data?.categories ?? [];
  const sharedCat = cats.find((c) => ['shared', t('Shared').toLowerCase()].includes(c.name.trim().toLowerCase()));
  const [catId, setCatId] = useState<number>(sharedCat?.id ?? -1);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const add = async () => {
    setBusy(true);
    try {
      let categoryId = catId;
      if (categoryId === -1) categoryId = (await api<{ id: number }>('/categories', 'POST', { name: t('Shared'), month, planned: 0 })).id;
      await api(`/groups/${groupId}/expenses/${expenseId}/budget`, 'POST', { categoryId });
      await Promise.all([refresh(), qc.invalidateQueries({ queryKey: ['group', groupId] })]);
      toast(t('Your share is in your budget.'));
      onDone();
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };
  return (
    <div className="form">
      <p>{t('Add your {amount} share to your budget? Only your part counts, never the whole bill.', { amount: fmtMoney(share, currency) })}</p>
      <Field icon="category" label={t('Category')}>
        <select className="input" value={catId} onChange={(e) => setCatId(Number(e.target.value))}>
          {!sharedCat && <option value={-1}>{t('New category: {name}', { name: t('Shared') })}</option>}
          {cats.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <FormError text={err} />
      <button type="button" className="btn primary block" disabled={busy} onClick={add}>
        {t('Add to my budget')}
      </button>
      <button type="button" className="btn text block" onClick={onDone}>
        {t('Not now')}
      </button>
      <p className="tiny mute">{t('You can add it later from the group.')}</p>
    </div>
  );
}

interface Activity { id: number; kind: string; detail: Record<string, unknown>; at: string; memberId: number | null; name: string | null }

/** Who changed what, newest first (so nobody can quietly change an amount). */
export function GroupActivity({ g }: { g: GroupDetail }) {
  // Fetched fresh each time the sheet opens (3.2.0: a cached list missed changes made since it was last opened).
  const q = useQuery({
    queryKey: ['group-activity', g.group.id],
    queryFn: () => api<{ activity: Activity[] }>(`/groups/${g.group.id}/activity`),
    refetchOnMount: 'always',
  });
  const cur = g.group.currency;
  const who = (a: Activity) => (a.memberId === g.me.memberId ? t('You') : a.name ? iso(a.name) : t('Someone'));
  const member = (id: unknown) => {
    const m = g.members.find((x) => x.id === Number(id));
    return !m ? '?' : m.isMe ? t('You') : iso(m.name);
  };
  const text = (a: Activity) => {
    const d = a.detail;
    const amount = typeof d.amount === 'number' ? fmtMoney(d.amount, cur) : '';
    const what = typeof d.description === 'string' && d.description ? iso(d.description) : t('a shared expense');
    switch (a.kind) {
      case 'created':
        return t('{who} made the group', { who: who(a) });
      case 'joined':
        return t('{who} joined', { who: who(a) });
      case 'invited':
        return t('{who} invited {name}', { who: who(a), name: String(d.name ?? '') });
      case 'invite_link':
        return t('{who} made an invite link', { who: who(a) });
      case 'renamed':
        return t('{who} renamed the group to {name}', { who: who(a), name: String(d.to ?? '') });
      case 'expense_added':
        return t('{who} added {what} ({amount})', { who: who(a), what, amount });
      case 'expense_edited': {
        const b = d.before as { amount?: number; description?: string } | undefined;
        const f = d.after as { amount?: number; description?: string } | undefined;
        const changed = b && f && b.amount !== f.amount ? ` (${fmtMoney(b.amount ?? 0, cur)} → ${fmtMoney(f.amount ?? 0, cur)})` : '';
        return t('{who} changed {what}', { who: who(a), what: f?.description || t('a shared expense') }) + changed;
      }
      case 'expense_deleted':
        return t('{who} deleted {what} ({amount})', { who: who(a), what, amount });
      case 'settled':
        return t('{from} paid {to} {amount}', { from: member(d.from), to: member(d.to), amount });
      case 'settlement_removed':
        return t('{who} removed a payment of {amount}', { who: who(a), amount });
      case 'payment_sent':
        return t('{from} marked {amount} as paid to {to}', { from: member(d.from), to: member(d.to), amount });
      case 'payment_rejected':
        return t('{who} said the {amount} payment didn’t arrive', { who: who(a), amount });
      // 3.2.0 repeating shared bills
      case 'bill_created':
        return t('{who} set up {what} to repeat ({amount})', { who: who(a), what, amount });
      case 'bill_edited':
        return t('{who} changed the repeating bill {what}', { who: who(a), what });
      case 'bill_paused':
        return t('{who} paused {what}', { who: who(a), what });
      case 'bill_resumed':
        return t('{who} resumed {what}', { who: who(a), what });
      case 'bill_deleted':
        return t('{who} stopped {what} repeating', { who: who(a), what });
      case 'bill_skipped':
        return t('{who} skipped {what} for {date}', { who: who(a), what, date: shortDate(String(d.date ?? '')) });
      case 'left':
        return t('{who} left the group', { who: who(a) });
      case 'removed':
        return t('{who} removed {name}', { who: who(a), name: member(d.memberId) });
      default:
        return a.kind;
    }
  };
  if (q.isError) return <p className="form-error">{(q.error as Error).message}</p>;
  return (
    <div>
      {(q.data?.activity ?? []).map((a) => (
        <div key={a.id} className="activity-row">
          <span className="small block">{text(a)}</span>
          <span className="tiny mute">{shortDate(String(a.at).slice(0, 10))}</span>
        </div>
      ))}
    </div>
  );
}
