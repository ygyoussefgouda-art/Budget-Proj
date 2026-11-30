/**
 * 3.0.0 Shared budgets: one group. Everyone's balance, the shared expenses (who paid, your share) and, for the
 * owner, inviting people. Settle up and "add your share to your budget" come in Phase D (docs/PLAN-3.0.md).
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, HandCoins, History, Plus, Receipt, Repeat, UserMinus, UserPlus, X } from 'lucide-react';
import { hapticPattern } from '../native';
import { AddShareToBudget, GroupActivity, SettleUp } from '../components/GroupExtras';
import { useOverlay } from '../components/Overlays';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { GroupInvite } from '../components/GroupInvite';
import { Sheet } from '../components/Overlays';
import { SharedExpenseForm } from '../components/SharedExpenseForm';
import { Card, Empty, IconButton, PageHeader, SectionTitle } from '../components/ui';
import {
  iso,
  myShare,
  repeatsKey,
  toneFor,
  type GroupBill,
  type GroupBillDue,
  type GroupBills,
  type GroupDetail as Detail,
  type GroupExpense,
  type GroupSettlement,
} from '../domain/groups';
import { fmtMoney } from '../domain/money';
import { t } from '../i18n';
import { shortDate } from '../state';
import { myBalanceText } from './Groups';

export default function GroupDetail() {
  const { id = '' } = useParams();
  const groupId = Number(id);
  const nav = useNavigate();
  const q = useQuery({ queryKey: ['group', groupId], queryFn: () => api<Detail>(`/groups/${groupId}`), enabled: groupId > 0 });
  const qc = useQueryClient();
  const { toast, confirm } = useOverlay();
  const [form, setForm] = useState<{ edit?: GroupExpense; repeating?: boolean; bill?: GroupBill; due?: { bill: GroupBill; date: string } } | null>(null);
  // 3.2.0 repeating shared bills ("ask first": due ones show Add / Skip here)
  const billsQ = useQuery({ queryKey: ['group-bills', groupId], queryFn: () => api<GroupBills>(`/groups/${groupId}/bills`), enabled: groupId > 0 });
  const [inviting, setInviting] = useState(false);
  const [settling, setSettling] = useState(false);
  const [history, setHistory] = useState(false);
  const [toBudget, setToBudget] = useState<{ id: number; share: number } | null>(null);
  const g = q.data;
  const back = <IconButton icon={ArrowLeft} label={t('Back')} onClick={() => nav('/groups')} flip />;

  if (!g) {
    return (
      <div className="page">
        <PageHeader title={t('Group')} left={back} />
        {q.isError && <p className="form-error">{(q.error as Error).message}</p>}
      </div>
    );
  }
  const cur = g.group.currency;
  const money = (n: number) => fmtMoney(n, cur);
  const me = g.members.find((m) => m.isMe);
  const name = (memberId: number) => {
    const m = g.members.find((x) => x.id === memberId);
    return !m ? '?' : m.isMe ? t('You') : iso(m.name);
  };
  /** The same, in the middle of a sentence ("omar paid you"). */
  const nameIn = (memberId: number) => (g.members.find((x) => x.id === memberId)?.isMe ? t('you') : name(memberId));
  const owner = g.me.role === 'owner' && g.me.status === 'active';
  const active = g.me.status === 'active';
  const shown = g.members.filter((m) => m.status !== 'invited');
  const reload = () => Promise.all([qc.invalidateQueries({ queryKey: ['group', groupId] }), qc.invalidateQueries({ queryKey: ['groups'] })]);
  const unsettled = g.members.some((m) => m.balance !== 0);

  const leave = async () => {
    if ((me?.balance ?? 0) !== 0) return toast(t('Settle up first: you can leave when your balance here is 0.'));
    const ok = await confirm(t('Leave {group}?', { group: g.group.name }), t('Your past expenses stay in the group. You can be invited back later.'), t('Leave'));
    if (!ok) return;
    try {
      await api(`/groups/${groupId}/leave`, 'POST');
      await qc.invalidateQueries({ queryKey: ['groups'] });
      nav('/groups', { replace: true });
    } catch (x) {
      toast((x as Error).message);
    }
  };
  const removeMember = async (memberId: number, who: string) => {
    const ok = await confirm(t('Remove {name} from the group?', { name: who }), t('Their past expenses stay. They can be invited back later.'), t('Remove'));
    if (!ok) return;
    try {
      await api(`/groups/${groupId}/members/${memberId}`, 'DELETE');
      await reload();
    } catch (x) {
      toast((x as Error).message);
    }
  };
  /** Two-step payments: the person paid confirms; removing one always asks first (it changes everyone's balance). */
  const removePayment = async (s: GroupSettlement) => {
    const vars = { from: name(s.from), to: name(s.to), amount: money(s.amount), group: g.group.name };
    const ok = s.confirmed
      ? await confirm(t('Remove this payment?'), t('{from} will owe {to} {amount} again. Everyone in {group} sees this.', vars), t('Remove'))
      : s.canConfirm
        ? await confirm(t('Didn’t get it?'), t('{from} will be told the {amount} didn’t arrive, and the balance stays as it was.', vars), t('Not received'))
        : await confirm(t('Take back this payment?'), t('It hasn’t counted yet. {to} won’t be asked to confirm it.', vars), t('Take back'));
    if (!ok) return;
    try {
      await api(`/groups/${groupId}/settlements/${s.id}`, 'DELETE');
      await reload();
    } catch (x) {
      toast((x as Error).message);
    }
  };
  const bills = billsQ.data?.bills ?? [];
  const pays = (memberId: number) => (g.members.find((x) => x.id === memberId)?.isMe ? t('You pay') : t('{name} pays', { name: name(memberId) }));
  const due = billsQ.data?.due ?? [];
  const billOf = (d: GroupBillDue) => bills.find((b) => b.id === d.billId);
  const repeats = (b: GroupBill) => {
    const r = repeatsKey(b);
    return t(r.key, b.every === 'week' ? { day: t(String(r.vars.day)) } : r.vars);
  };
  /** The group owner can remove a bill someone else set up (not change it). */
  const removeBill = async (b: GroupBill) => {
    const ok = await confirm(t('Remove {name}?', { name: iso(b.description) }), t('It stops repeating. Times it was already added stay in the group.'), t('Remove'));
    if (!ok) return;
    try {
      await api(`/groups/${groupId}/bills/${b.id}`, 'DELETE');
      await Promise.all([qc.invalidateQueries({ queryKey: ['group-bills', groupId] }), qc.invalidateQueries({ queryKey: ['inbox'] })]);
      toast(t('Repeating bill removed.'));
    } catch (x) {
      toast((x as Error).message);
    }
  };
  const skipBill = async (d: GroupBillDue) => {
    const ok = await confirm(
      t('Skip {name} for {date}?', { name: iso(d.description), date: shortDate(d.date) }),
      t('Nothing is added for that date. Everyone in {group} sees that you skipped it.', { group: g.group.name }),
      t('Skip'),
    );
    if (!ok) return;
    try {
      await api(`/groups/${groupId}/bills/${d.billId}/skip`, 'POST', { date: d.date });
      await Promise.all([qc.invalidateQueries({ queryKey: ['group-bills', groupId] }), qc.invalidateQueries({ queryKey: ['inbox'] })]);
      toast(t('Skipped.'));
    } catch (x) {
      toast((x as Error).message);
      void qc.invalidateQueries({ queryKey: ['group-bills', groupId] });
    }
  };
  const confirmPayment = async (s: GroupSettlement) => {
    try {
      const r = await api<{ allSettled: boolean }>(`/groups/${groupId}/settlements/${s.id}/confirm`, 'POST');
      await Promise.all([reload(), qc.invalidateQueries({ queryKey: ['inbox'] })]);
      if (r.allSettled) {
        hapticPattern('success');
        toast(t('All settled in {group}.', { group: g.group.name }));
      } else toast(t('Payment confirmed.'));
    } catch (x) {
      toast((x as Error).message);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title={g.group.name}
        left={back}
        right={
          <span className="row">
            {/* 3.0.0 Phase E: the activity log is a trust feature, so it sits up top */}
            <IconButton icon={History} label={t('Activity')} onClick={() => setHistory(true)} />
            {owner && <IconButton icon={UserPlus} label={t('Invite people')} onClick={() => setInviting(true)} />}
          </span>
        }
      />

      <Card className="hero group-hero">
        <div className="hero-label">{t('Your balance')}</div>
        <div className={`hero-value ${me && me.balance > 0 ? 'owed-text' : ''}`}>{myBalanceText(me?.balance ?? 0, cur)}</div>
        {!active && <p className="small mute">{t('You are no longer in this group. You can still see it.')}</p>}
      </Card>

      {/* 3.0.0 Phase E (owner's choice): a payment counts once the person paid confirms it; that answer comes first */}
      {g.settlements
        .filter((s) => s.canConfirm)
        .map((s) => (
          <Card key={s.id} className="loan-request">
            <div className="row between">
              <strong>{t('{name} says they paid you', { name: name(s.from) })}</strong>
              <strong className="txn-amount">{money(s.amount)}</strong>
            </div>
            <p className="tiny mute">
              {shortDate(s.date)}
              {s.note ? ` · ${s.note}` : ''} · {t('It counts once you confirm it arrived.')}
            </p>
            <div className="request-actions">
              <button type="button" className="btn primary grow" onClick={() => confirmPayment(s)}>
                <Check size={18} /> {t('Got it')}
              </button>
              <button type="button" className="btn tonal grow" onClick={() => removePayment(s)}>
                {t('Not received')}
              </button>
            </div>
          </Card>
        ))}

      {/* 3.2.0 (owner's choice: ask first): a repeating bill that's due waits here for Add or Skip */}
      {active &&
        due.map((d) => {
          const b = billOf(d);
          return (
            <Card key={`${d.billId}:${d.date}`} className="loan-request bill-due">
              <div className="row between">
                <strong>{t('{name} is due', { name: d.description })}</strong>
                <strong className="txn-amount">{money(d.amount)}</strong>
              </div>
              <p className="tiny mute">
                {shortDate(d.date)} · {pays(d.paidBy)}
              </p>
              <div className="request-actions">
                {b && d.canAdd && (
                  <button type="button" className="btn primary grow" onClick={() => setForm({ due: { bill: b, date: d.date } })}>
                    <Plus size={18} /> {t('Add')}
                  </button>
                )}
                {d.canSkip && (
                  <button type="button" className="btn tonal grow" onClick={() => skipBill(d)}>
                    {t('Skip')}
                  </button>
                )}
              </div>
            </Card>
          );
        })}

      <SectionTitle>{t('Members')}</SectionTitle>
      <Card className="group-members">
        {shown.map((m) => (
          <div key={m.id} className="member-row">
            <span className={`avatar is-pastel tone-${toneFor(m.id)}`} aria-hidden="true">
              {m.name.slice(0, 1).toUpperCase()}
            </span>
            <span className="grow">
              <strong className="block">{m.isMe ? t('You') : m.name}</strong>
              <span className="tiny mute">
                {m.former ? t('Former member') : m.role === 'owner' ? t('Owner') : t('Member')}
              </span>
            </span>
            <span className={`member-balance ${m.balance > 0 ? 'owed-text' : m.balance < 0 ? '' : 'mute'}`}>
              {m.balance > 0 ? t('gets back {amount}', { amount: money(m.balance) }) : m.balance < 0 ? t('owes {amount}', { amount: money(-m.balance) }) : t('square')}
            </span>
            {owner && !m.isMe && !m.former && m.balance === 0 && (
              <button type="button" className="icon-btn small" aria-label={t('Remove {name} from the group', { name: m.name })} onClick={() => removeMember(m.id, m.name)}>
                <UserMinus size={17} />
              </button>
            )}
          </div>
        ))}
        {unsettled && (
          <button type="button" className="btn tonal block" style={{ marginTop: 10 }} onClick={() => setSettling(true)}>
            <HandCoins size={18} /> {t('Settle up')}
          </button>
        )}
        {shown.length === 1 && owner && (
          <button type="button" className="btn tonal block" style={{ marginTop: 10 }} onClick={() => setInviting(true)}>
            <UserPlus size={18} /> {t('Invite people')}
          </button>
        )}
      </Card>

      {active && (
        <button type="button" className="btn primary block" onClick={() => setForm({})}>
          <Plus size={18} /> {t('Add shared expense')}
        </button>
      )}

      {/* 3.2.0 repeating shared bills: rent, internet, a weekly cleaner */}
      {(bills.length > 0 || active) && (
        <>
          <SectionTitle>{t('Repeating bills')}</SectionTitle>
          {bills.length === 0 && <p className="small mute">{t('Rent, internet or a weekly cleaner: set it up once, and Masrofy asks when it’s due.')}</p>}
          <div className="list">
            {bills.map((b) => {
              const body = (
                <>
                  <span className="avatar" aria-hidden="true">
                    <Repeat size={19} />
                  </span>
                  <span className="grow">
                    <span className="txn-title">{b.description}</span>
                    <span className="tiny mute block">
                      {repeats(b)} · {pays(b.paidBy)}
                    </span>
                    <span className="tiny mute block">
                      {b.paused ? t('Paused') : b.nextDate ? t('Next: {date}', { date: shortDate(b.nextDate) }) : ''}
                    </span>
                  </span>
                  <span className="txn-amount">{money(b.amount)}</span>
                </>
              );
              return (
                <div key={b.id} className={`list-item ${b.paused ? 'is-paused' : ''}`}>
                  {b.canEdit ? (
                    <button type="button" className="list-main" onClick={() => setForm({ bill: b })}>
                      {body}
                    </button>
                  ) : (
                    <div className="list-main is-static">{body}</div>
                  )}
                  {!b.canEdit && b.canRemove && (
                    <button type="button" className="icon-btn" aria-label={t('Remove {name}', { name: b.description })} onClick={() => removeBill(b)}>
                      <X size={18} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {active && (
            <button type="button" className="btn tonal block" onClick={() => setForm({ repeating: true })}>
              <Repeat size={18} /> {t('Set up a repeating bill')}
            </button>
          )}
        </>
      )}

      <SectionTitle>{t('Shared expenses')}</SectionTitle>
      {g.expenses.length === 0 && <Empty text={t('Nothing shared yet. Add the first bill, and everyone sees who owes what.')} />}
      <div className="list">
        {g.expenses.map((e) => {
          const mine = myShare(e, g.me.memberId);
          const open = () => setForm({ edit: e });
          // Someone else's expense is read, not "disabled": a plain row for screen readers too.
          const body = (
            <>
              <span className="avatar" aria-hidden="true">
                <Receipt size={19} />
              </span>
              <span className="grow">
                <span className="txn-title">{e.description || t('Shared expense')}</span>
                <span className="tiny mute block">
                  {t('{name} paid {amount}', { name: name(e.paidBy), amount: money(e.amount) })} · {shortDate(e.date)}
                  {e.edited ? ` · ${t('edited')}` : ''}
                </span>
              </span>
              <span className="group-share">
                <span className="tiny mute block">{mine > 0 ? t('Your share') : t('Not in it')}</span>
                {mine > 0 && <span className="txn-amount">{money(mine)}</span>}
                {mine > 0 && e.inMyBudget && <span className="tiny owed-text block">{t('In your budget')}</span>}
              </span>
            </>
          );
          return (
            <div key={e.id} className={`list-item ${mine > 0 && !e.inMyBudget && g.sameCurrency ? 'has-share' : ''}`}>
              {e.canEdit ? (
                <button type="button" className="list-main" onClick={open}>
                  {body}
                </button>
              ) : (
                <div className="list-main is-static">{body}</div>
              )}
              {mine > 0 && !e.inMyBudget && g.sameCurrency && (
                <button type="button" className="btn text small add-share" onClick={() => setToBudget({ id: e.id, share: mine })}>
                  {t('Add to my budget')}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {g.expenses.some((e) => e.canEdit) && <p className="tiny mute">{t('Tap an expense you added or paid to change it.')}</p>}

      {g.settlements.length > 0 && (
        <>
          <SectionTitle>{t('Payments')}</SectionTitle>
          <div className="list">
            {g.settlements.map((s) => (
              <div key={s.id} className={`list-item payment-row ${s.confirmed ? '' : 'is-waiting'}`}>
                <span className="grow small">
                  {t('{from} paid {to} {amount}', { from: name(s.from), to: nameIn(s.to), amount: money(s.amount) })}
                  <span className="tiny mute block">
                    {shortDate(s.date)}
                    {s.note ? ` · ${s.note}` : ''} ·{' '}
                    {s.confirmed
                      ? t('Confirmed by {name}', { name: nameIn(s.to) })
                      : t('Waiting for {name} to confirm', { name: nameIn(s.to) })}
                  </span>
                </span>
                {s.canDelete && !s.canConfirm && (
                  <button type="button" className="icon-btn" aria-label={s.confirmed ? t('Remove this payment') : t('Take back this payment')} onClick={() => removePayment(s)}>
                    <X size={18} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      <div className="group-actions">
        {active && (
          <button type="button" className="btn text small danger-text" onClick={leave}>
            {t('Leave group')}
          </button>
        )}
      </div>

      <Sheet open={settling} onClose={() => setSettling(false)} title={t('Settle up')}>
        {settling && <SettleUp g={g} onDone={() => setSettling(false)} />}
      </Sheet>
      <Sheet open={history} onClose={() => setHistory(false)} title={t('Activity')}>
        {history && <GroupActivity g={g} />}
      </Sheet>
      <Sheet open={!!toBudget} onClose={() => setToBudget(null)} title={t('Your share')}>
        {toBudget && <AddShareToBudget groupId={groupId} expenseId={toBudget.id} share={toBudget.share} currency={cur} onDone={() => setToBudget(null)} />}
      </Sheet>

      <Sheet
        open={!!form}
        onClose={() => setForm(null)}
        title={
          form?.bill
            ? t('Repeating bill')
            : form?.repeating
              ? t('Set up a repeating bill')
              : form?.due
                ? form.due.bill.description
                : form?.edit
                  ? t('Edit shared expense')
                  : t('Add shared expense')
        }
      >
        {form && (
          <SharedExpenseForm
            g={g}
            edit={form.edit}
            repeating={form.repeating}
            bill={form.bill}
            due={form.due}
            onDone={(added) => {
              setForm(null);
              // Owner's decision: ask each time whether my share goes into my own budget.
              if (added && added.myShare > 0 && g.sameCurrency) setToBudget({ id: added.id, share: added.myShare });
            }}
          />
        )}
      </Sheet>
      <Sheet open={inviting} onClose={() => setInviting(false)} title={t('Invite people')}>
        {inviting && <GroupInvite groupId={g.group.id} groupName={g.group.name} inGroup={g.members.filter((m) => !m.former).map((m) => m.name)} />}
      </Sheet>
    </div>
  );
}
