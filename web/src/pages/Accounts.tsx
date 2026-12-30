import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, ArrowDownLeft, ArrowLeft, ArrowLeftRight, ArrowUpRight, Pencil, Plus, Scale, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import { ACCOUNT_ICONS } from '../components/AccountPicker';
import { Sheet, useOverlay } from '../components/Overlays';
import { TankAdd, TankFace } from '../components/Tank';
import { Card, COLORS, Empty, Field, FieldIcon, FormError, HeroMoney, IconButton, MoneyInput, MotionList, PageHeader, PageSum, SaveButton, SectionTitle, Segmented, tint } from '../components/ui';
import type { Account } from '../domain/calc';
import { parseMoney, parseSignedMoney, plain } from '../domain/money';
import { t } from '../i18n';
import { DateChips } from './Expenses';
import { monthLabel, shortDate, todayIso, useApp } from '../state';

/**
 * 4.0.0 Accounts (owner: "Accounts + Year review"): where the money is, like cash, a bank account or a phone wallet.
 * Each one starts from the balance typed in today; from then on entries that name it move it. Optional: with none,
 * the app looks exactly as before.
 */
export const accountsKey = ['accounts'];
interface AccountsReply { accounts: Account[]; total: number }
interface Move { date: string; amount: number; kind: string; id: number | null; title: string; sub: string }
interface MovesReply { account: Account; moves: Move[]; more: boolean }

const KINDS: { value: Account['kind']; label: () => string }[] = [
  { value: 'bank', label: () => t('Bank') },
  { value: 'cash', label: () => t('Cash') },
  { value: 'wallet', label: () => t('Wallet') },
  { value: 'other', label: () => t('Other') },
];

function useAccountList() {
  return useQuery({ queryKey: accountsKey, queryFn: () => api<AccountsReply>('/accounts') });
}

/** After any change: the list, the open account and Home's total (/state) all move together. */
function useAccountsRefresh() {
  const qc = useQueryClient();
  const { refresh } = useApp();
  return async () => {
    await Promise.all([qc.invalidateQueries({ queryKey: accountsKey }), refresh()]);
  };
}

function KindIcon({ kind, size = 18 }: { kind: Account['kind']; size?: number }) {
  const Icon = ACCOUNT_ICONS[kind];
  return (
    <span className="avatar" style={{ background: tint(COLORS.accent, 14), color: COLORS.accent }} aria-hidden="true">
      <Icon size={size} />
    </span>
  );
}

export default function Accounts() {
  const { fmt } = useApp();
  const nav = useNavigate();
  const list = useAccountList();
  const [adding, setAdding] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const all = list.data?.accounts ?? [];
  const active = all.filter((a) => !a.archived);
  const archived = all.filter((a) => a.archived);
  // A tank's water is its share of the money there is; one below zero takes nothing from the others' shares.
  const inAll = active.reduce((s, a) => s + Math.max(0, a.balance), 0);

  const row = (a: Account) => (
    <div key={a.id} data-motion-key={a.id} className="list-item">
      <button type="button" className="list-main" onClick={() => nav(`/accounts/${a.id}`)}>
        <KindIcon kind={a.kind} />
        <span className="grow">
          <span className="txn-title">{a.name}</span>
          <span className="tiny mute block">{KINDS.find((k) => k.value === a.kind)?.label()}</span>
        </span>
        <span className="txn-amount" style={{ color: a.balance < 0 ? COLORS.red : COLORS.text }}>
          {fmt(a.balance)}
        </span>
      </button>
    </div>
  );

  return (
    <div className="page">
      <PageHeader title={t('Accounts')} left={<IconButton icon={ArrowLeft} label={t('Back')} onClick={() => nav('/more')} flip />} />
      {list.isLoading ? null : active.length === 0 && archived.length === 0 ? (
        <>
          <Empty text={t('Add your cash, bank account or phone wallet to see how much is in each one. Type what is in it today; from then on your entries keep it up to date.')} art="wallet" />
          <button type="button" className="btn primary block" onClick={() => setAdding(true)}>
            <Plus size={18} aria-hidden="true" /> {t('Add an account')}
          </button>
        </>
      ) : (
        <>
          <PageSum
            label={t('Total money')}
            value={list.data?.total ?? 0}
            format={fmt}
            note={active.length === 1 ? t('In 1 account') : t('In {n} accounts', { n: active.length })}
          />
          {active.length === 0 && <p className="small mute">{t('All your accounts are archived.')}</p>}
          <MotionList className="tanks">
            {active.map((a) => {
              const Icon = ACCOUNT_ICONS[a.kind];
              const share = a.balance > 0 ? a.balance / inAll : 0;
              const pct = Math.round(share * 100);
              return (
                <Link key={a.id} data-motion-key={a.id} to={`/accounts/${a.id}`} className={`tank ${a.balance < 0 ? 'is-over' : ''}`}>
                  <TankFace
                    name={
                      <>
                        <Icon size={16} aria-hidden="true" />
                        <strong><bdi>{a.name}</bdi></strong>
                      </>
                    }
                    main={fmt(a.balance)}
                    sub={a.balance < 0 ? t('Below zero') : t('{pct}% of your money', { pct: share > 0 && pct === 0 ? '<1' : pct })}
                    level={share}
                  />
                </Link>
              );
            })}
            <TankAdd label={t('Add an account')} onClick={() => setAdding(true)} />
          </MotionList>
          <p className="tiny mute tanks-tip">{t('Pick the account when you add an expense or income. Set where your monthly income lands on Budget → Monthly income.')}</p>
          {archived.length > 0 && (
            <>
              <button type="button" className="btn text small" aria-expanded={showArchived} onClick={() => setShowArchived((v) => !v)}>
                {showArchived ? t('Hide archived') : t('Archived ({n})', { n: archived.length })}
              </button>
              {showArchived && <div className="list">{archived.map(row)}</div>}
            </>
          )}
        </>
      )}
      <Sheet open={adding} onClose={() => setAdding(false)} title={t('New account')}>
        {adding && <AccountForm onDone={() => setAdding(false)} />}
      </Sheet>
    </div>
  );
}

/** New account (name, kind, today's balance) or rename / change kind of an existing one. */
function AccountForm({ edit, onDone }: { edit?: Account; onDone: () => void }) {
  const { user } = useApp();
  const done = useAccountsRefresh();
  const [name, setName] = useState(edit?.name ?? '');
  const [kind, setKind] = useState<Account['kind']>(edit?.kind ?? 'bank');
  const [balance, setBalance] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!name.trim()) return setErr(t('Give the account a name.'));
    const bal = balance.trim() ? parseSignedMoney(balance) : 0;
    if (bal === null) return setErr(t('Use numbers only (leave a field empty for 0).'));
    setBusy(true);
    try {
      if (edit) await api(`/accounts/${edit.id}`, 'PUT', { name: name.trim(), kind });
      else await api('/accounts', 'POST', { name: name.trim(), kind, balance: bal });
      await done();
      onDone();
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="form">
      {!edit && (
        <Field big label={t('How much is in it today?')} hint={t('Older entries are not counted. Only what you add from today on moves this balance.')}>
          <MoneyInput value={balance} onChange={setBalance} suffix={user.currency} />
        </Field>
      )}
      <Field icon="note" label={t('Name')}>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder={t('e.g. Bank, Cash, Wallet')} autoFocus={!edit} />
      </Field>
      <div className="field" role="group" aria-label={t('Kind')}>
        <span className="field-label"><FieldIcon name="account" /><span>{t('Kind')}</span></span>
        <div className="chips wrap account-chips">
          {KINDS.map((k) => {
            const Icon = ACCOUNT_ICONS[k.value];
            return (
              <button key={k.value} type="button" className={`chip ${kind === k.value ? 'on' : ''}`} aria-pressed={kind === k.value} onClick={() => setKind(k.value)}>
                <Icon size={16} aria-hidden="true" />
                <span>{k.label()}</span>
              </button>
            );
          })}
        </div>
      </div>
      <FormError text={err} />
      <SaveButton label={edit ? t('Save changes') : t('Add account')} busy={busy} />
    </form>
  );
}

const PAGE = 50;

/** One account: its balance, what moved it (newest first), Transfer and Fix balance. */
export function AccountDetail() {
  const { id } = useParams();
  const accountId = Number(id);
  const { fmt } = useApp();
  const nav = useNavigate();
  const { confirm, toast } = useOverlay();
  const done = useAccountsRefresh();
  const qc = useQueryClient();
  const [limit, setLimit] = useState(PAGE);
  const [sheet, setSheet] = useState<'edit' | 'transfer' | 'fix' | null>(null);
  const others = (useAccountList().data?.accounts ?? []).filter((a) => !a.archived && a.id !== accountId);
  const moves = useQuery({
    queryKey: [...accountsKey, accountId, limit],
    queryFn: () => api<MovesReply>(`/accounts/${accountId}/moves?limit=${limit}`),
    placeholderData: (prev) => prev,
    enabled: Number.isInteger(accountId) && accountId > 0,
  });
  const back = () => nav('/accounts');
  const a = moves.data?.account;

  if (moves.isError) {
    return (
      <div className="page">
        <PageHeader title={t('Account')} left={<IconButton icon={ArrowLeft} label={t('Back')} onClick={back} flip />} />
        <Empty text={t('This account no longer exists.')} art="wallet" />
        <button type="button" className="btn tonal block" onClick={back}>
          {t('Back to Accounts')}
        </button>
      </div>
    );
  }
  if (!a) return null;

  const archive = async (on: boolean) => {
    try {
      await api(`/accounts/${a.id}`, 'PUT', { archived: on });
      await done();
      toast(on ? t('"{name}" archived. It no longer counts in your total.', { name: a.name }) : t('"{name}" is back.', { name: a.name }));
      if (on) back();
    } catch (x) {
      toast((x as Error).message);
    }
  };
  const remove = async () => {
    if (!(await confirm(t('Delete account?'), t('Delete "{name}"? This cannot be undone.', { name: a.name }), t('Delete')))) return;
    try {
      await api(`/accounts/${a.id}`, 'DELETE');
      await done();
      toast(t('"{name}" deleted.', { name: a.name }));
      back();
    } catch (x) {
      // Used by entries: offer to archive instead (keeps its history)
      if (x instanceof ApiError && x.code === 'in_use') {
        if (await confirm(t('Archive instead?'), t('"{name}" has history, so it can only be archived. It keeps its history and leaves your total.', { name: a.name }), t('Archive'))) {
          await archive(true);
        }
      } else toast((x as Error).message);
    }
  };
  const undoMove = async (m: Move) => {
    if (m.id === null) return;
    const path = m.kind === 'fix' ? `/account-adjustments/${m.id}` : `/account-transfers/${m.id}`;
    const what = m.kind === 'fix' ? t('Remove this correction?') : t('Remove this transfer?');
    if (!(await confirm(what, t('Both balances go back to how they were.'), t('Remove')))) return;
    try {
      await api(path, 'DELETE');
      await done();
      await qc.invalidateQueries({ queryKey: accountsKey });
    } catch (x) {
      toast((x as Error).message);
    }
  };

  const list = moves.data?.moves ?? [];
  return (
    <div className="page">
      <PageHeader
        title={a.name}
        left={<IconButton icon={ArrowLeft} label={t('Back')} onClick={back} flip />}
        right={
          <div className="row gap">
            <IconButton icon={Pencil} label={t('Edit account')} onClick={() => setSheet('edit')} />
            <IconButton icon={Trash2} label={t('Delete account')} onClick={remove} />
          </div>
        }
      />
      <Card className="hero">
        <div className="mute small">{a.archived ? t('Archived') : t('Balance today')}</div>
        <div className="hero-value" style={{ color: a.balance < 0 ? COLORS.red : undefined }}>
          <HeroMoney value={a.balance} format={fmt} />
        </div>
        <div className="tiny mute">{t('Started with {amount} on {date}', { amount: fmt(a.startBalance), date: shortDate(a.startDate) })}</div>
      </Card>

      {a.archived ? (
        <button type="button" className="btn tonal block" onClick={() => archive(false)}>
          <ArchiveRestore size={18} aria-hidden="true" /> {t('Bring back')}
        </button>
      ) : (
        <div className="grid2">
          <button type="button" className="btn primary pill-btn" onClick={() => setSheet('transfer')} disabled={others.length === 0} title={others.length === 0 ? t('Add another account to move money between them.') : undefined}>
            <ArrowLeftRight size={18} aria-hidden="true" /> {t('Transfer')}
          </button>
          <button type="button" className="btn outline pill-btn" onClick={() => setSheet('fix')}>
            <Scale size={18} aria-hidden="true" /> {t('Fix balance')}
          </button>
        </div>
      )}

      <SectionTitle>{t('History')}</SectionTitle>
      {list.length === 0 && <Empty text={t('Nothing has moved this balance yet. Pick this account when you add an expense or income.')} art="wallet" />}
      <div className="list">
        {list.map((m, i) => {
          const incoming = m.amount > 0;
          const color = incoming ? COLORS.accent : COLORS.text;
          const Icon = m.kind.startsWith('transfer') ? ArrowLeftRight : m.kind === 'fix' ? Scale : incoming ? ArrowDownLeft : ArrowUpRight;
          const removable = m.kind === 'fix' || m.kind.startsWith('transfer');
          const body = (
            <>
              <span className="avatar" style={{ background: tint(color, 14), color }} aria-hidden="true">
                <Icon size={18} className="flip-rtl" />
              </span>
              <span className="grow">
                <span className="txn-title">{moveTitle(m)}</span>
                <span className="tiny mute block">
                  {shortDate(m.date)}
                  {moveSub(m) ? ` · ${moveSub(m)}` : ''}
                </span>
              </span>
              <span className="txn-amount" style={{ color }}>
                {fmt(Math.abs(m.amount), incoming ? '+' : '−')}
              </span>
            </>
          );
          return (
            <div key={`${m.kind}-${m.id ?? m.sub}-${i}`} className="list-item">
              {removable ? (
                <button type="button" className="list-main" onClick={() => undoMove(m)} aria-label={`${moveTitle(m)}: ${t('Remove')}`}>
                  {body}
                </button>
              ) : (
                <div className="list-main">{body}</div>
              )}
            </div>
          );
        })}
      </div>
      {moves.data?.more && (
        <button type="button" className="btn ghost block" onClick={() => setLimit((l) => l + PAGE)}>
          {t('Show more')}
        </button>
      )}
      {!a.archived && (
        <button type="button" className="btn text small" onClick={() => archive(true)}>
          <Archive size={16} aria-hidden="true" /> {t('Archive this account')}
        </button>
      )}

      <Sheet open={sheet === 'edit'} onClose={() => setSheet(null)} title={t('Edit account')}>
        {sheet === 'edit' && <AccountForm edit={a} onDone={() => setSheet(null)} />}
      </Sheet>
      <Sheet open={sheet === 'transfer'} onClose={() => setSheet(null)} title={t('Transfer')}>
        {sheet === 'transfer' && <TransferForm from={a} others={others} onDone={() => setSheet(null)} />}
      </Sheet>
      <Sheet open={sheet === 'fix'} onClose={() => setSheet(null)} title={t('Fix balance')}>
        {sheet === 'fix' && <FixForm account={a} onDone={() => setSheet(null)} />}
      </Sheet>
    </div>
  );
}

function moveTitle(m: Move): string {
  switch (m.kind) {
    case 'income':
      return m.title === 'Extra income' ? t('Extra income') : m.title;
    case 'monthly-income':
      return t('Monthly income');
    case 'deposit':
      return t('Saved');
    case 'withdrawal':
      return t('Taken out of savings');
    case 'borrow':
      return t('Borrowed from {name}', { name: m.title });
    case 'repay':
      return t('Paid back {name}', { name: m.title });
    case 'lend':
      return t('Lent to {name}', { name: m.title });
    case 'received':
      return t('{name} paid me back', { name: m.title });
    case 'transfer-out':
      return t('To {name}', { name: m.title });
    case 'transfer-in':
      return t('From {name}', { name: m.title });
    case 'fix':
      return t('Balance fixed');
    default:
      return m.title;
  }
}

function moveSub(m: Move): string {
  switch (m.kind) {
    case 'income':
      return '';
    case 'monthly-income':
      return monthLabel(m.sub);
    case 'deposit':
    case 'withdrawal':
      return m.sub; // the goal's name
    case 'borrow':
    case 'repay':
    case 'lend':
    case 'received':
      return t('Loans');
    default:
      return m.sub; // category, or the transfer / correction note
  }
}

function TransferForm({ from, others, onDone }: { from: Account; others: Account[]; onDone: () => void }) {
  const { user, fmt } = useApp();
  const done = useAccountsRefresh();
  const [dir, setDir] = useState<'out' | 'in'>('out');
  const [other, setOther] = useState<number>(others[0]?.id ?? 0);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayIso());
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const v = parseMoney(amount);
    if (v === null || v <= 0) return setErr(t('Enter an amount greater than 0.'));
    if (!other) return setErr(t('Pick two different accounts.'));
    setBusy(true);
    try {
      const [a, b] = dir === 'out' ? [from.id, other] : [other, from.id];
      await api('/account-transfers', 'POST', { from: a, to: b, amount: v, date, note: note.trim() });
      await done();
      onDone();
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="form">
      <Segmented
        value={dir}
        onChange={setDir}
        options={[
          { value: 'out', label: t('Out of {name}', { name: from.name }) },
          { value: 'in', label: t('Into {name}', { name: from.name }) },
        ]}
      />
      <Field big label={t('Amount')}>
        <MoneyInput value={amount} onChange={setAmount} suffix={user.currency} autoFocus calc />
      </Field>
      <div className="field" role="group" aria-label={dir === 'out' ? t('To') : t('From')}>
        <span className="field-label"><FieldIcon name="account" /><span>{dir === 'out' ? t('To') : t('From')}</span></span>
        <div className="chips wrap account-chips">
          {others.map((o) => {
            const Icon = ACCOUNT_ICONS[o.kind];
            return (
              <button key={o.id} type="button" className={`chip ${other === o.id ? 'on' : ''}`} aria-pressed={other === o.id} onClick={() => setOther(o.id)}>
                <Icon size={16} aria-hidden="true" />
                <span>{o.name}</span>
                <span className="mute">{fmt(o.balance)}</span>
              </button>
            );
          })}
        </div>
      </div>
      <Field icon="note" label={t('Note (optional)')}>
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={100} placeholder={t('e.g. ATM withdrawal')} />
      </Field>
      <DateChips value={date} onChange={setDate} />
      <FormError text={err} />
      <SaveButton label={t('Move money')} busy={busy} />
    </form>
  );
}

/** "What does your bank show?" → stores the difference as a correction dated today. */
function FixForm({ account, onDone }: { account: Account; onDone: () => void }) {
  const { user, fmt } = useApp();
  const done = useAccountsRefresh();
  const { toast } = useOverlay();
  const [actual, setActual] = useState(plain(account.balance));
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const v = parseSignedMoney(actual);
  const diff = v === null ? null : v - account.balance;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (v === null) return setErr(t('Use numbers only (leave a field empty for 0).'));
    if (diff === 0) return onDone();
    setBusy(true);
    try {
      await api(`/accounts/${account.id}/fix`, 'POST', { actual: v });
      await done();
      toast(t('Balance fixed.'));
      onDone();
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="form">
      <Field big label={t('What does it really have now?')} hint={t('Masrofy shows {amount}.', { amount: fmt(account.balance) })}>
        <MoneyInput value={actual} onChange={setActual} suffix={user.currency} autoFocus />
      </Field>
      <p className="small" aria-live="polite">
        {diff === null || diff === 0
          ? t('Type what your bank, wallet or pocket shows.')
          : t('Masrofy is off by {amount}. Saving adds a correction for the difference.', { amount: fmt(Math.abs(diff)) })}
      </p>
      <FormError text={err} />
      <SaveButton label={t('Fix it')} busy={busy} />
    </form>
  );
}
