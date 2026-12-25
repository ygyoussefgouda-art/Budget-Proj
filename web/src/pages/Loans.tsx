import { ArrowLeft, CheckCircle2, ChevronDown, HandCoins, Plus, Users } from 'lucide-react';
import { useFriends } from '../social';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, saveWithConfirm } from '../api';
import { AccountPicker, defaultAccountId, rememberAccount, useAccounts } from '../components/AccountPicker';
import { Sheet, useOverlay } from '../components/Overlays';
import { DayMark, groupByDay } from '../components/Ledger';
import { SwipeRow } from '../components/SwipeRow';
import { TankFace } from '../components/Tank';
import { useUndoDelete } from '../components/useUndoDelete';
import {
  AddButton,
  COLORS,
  DeleteButton,
  Empty,
  Field,
  FormError,
  MotionList,
  IconButton,
  MoneyInput,
  PageHeader,
  SaveButton,
  SectionTitle,
  Segmented,
} from '../components/ui';
import { balances, outstanding, type LoanEntry } from '../domain/calc';
import { parseMoney, plain } from '../domain/money';
import { t } from '../i18n';
import { defaultDate, shortDate, useApp } from '../state';

export default function Loans() {
  const { data, fmt } = useApp();
  const nav = useNavigate();
  const { toast } = useOverlay();
  const undoDelete = useUndoDelete();
  const [borrowed, setBorrowed] = useState(true); // true = money I owe
  const [form, setForm] = useState<{ edit?: LoanEntry; person?: string } | null>(null);
  const [person, setPerson] = useState<string | null>(null);
  if (!data) return null;

  const people = balances(data.loans, borrowed);
  // 2.7.0 (owner's choice "Settled list"): people still owing stay on top; anyone paid back in full folds
  // into "Settled", with the day of the last entry (the day it was cleared).
  const active = people.filter((p) => !p.settled);
  const settled = people.filter((p) => p.settled);
  const lastDate = (name: string) =>
    data.loans
      .filter((l) => l.borrowed === borrowed && l.person.trim().toLowerCase() === name.trim().toLowerCase())
      .reduce((d, l) => (l.date > d ? l.date : d), '');
  const history = data.loans
    .filter((l) => l.borrowed === borrowed)
    .sort((x, y) => y.date.localeCompare(x.date) || y.id - x.id);
  const nothing = people.length === 0 && history.length === 0;

  // A person with all their entries, or one entry: deleted at once, with Undo in the toast.
  const removePerson = (name: string) =>
    undoDelete(`/loan-people?borrowed=${borrowed}&name=${encodeURIComponent(name)}`, t('{name} removed.', { name }));
  const del = (l: LoanEntry) => undoDelete(`/loans/${l.id}`);

  const row = (l: LoanEntry) => {
    const inflow = l.borrowed ? !l.repayment : l.repayment;
    // 2.1.0: one rule on every screen: "+" (money coming to you) in green, "−" (money going out) in ink.
    const color = inflow ? COLORS.accent : COLORS.text;
    const name = l.person;
    const label = l.borrowed
      ? l.repayment ? t('Paid back {name}', { name }) : t('Borrowed from {name}', { name })
      : l.repayment ? t('Received from {name}', { name }) : t('Lent to {name}', { name });
    // An entry made by splitting an expense is changed on that expense (Expenses tab), not here.
    // 3.0.0: an entry a friend wrote on a shared loan is theirs to change.
    const theirs = l.linked?.mine === false;
    const locked = !!l.expenseId || theirs;
    const lockedTip = () =>
      toast(theirs ? t('{name} added this entry, so only they can change it.', { name }) : t('This entry comes from a split expense. Edit or delete the expense instead.'));
    const edit = locked ? lockedTip : () => setForm({ edit: l });
    const more = [l.note, l.expenseId ? t('From a split expense') : '', l.linked ? t('Shared with {name}', { name }) : ''].filter(Boolean).join(' · ');
    return (
      <SwipeRow key={l.id} className="list-item" onDelete={locked ? lockedTip : () => del(l)} onEdit={edit}>
        <button type="button" className="list-main" onClick={edit}>
          <span className="grow">
            <span className="txn-title">{label}</span>
            {more && <span className="tiny mute block">{more}</span>}
          </span>
          <span className="txn-amount" style={{ color }}>
            {fmt(l.amount, inflow ? '+' : '−')}
          </span>
        </button>
        {!locked && <DeleteButton label={t('Delete entry')} onClick={() => del(l)} />}
      </SwipeRow>
    );
  };

  return (
    <div className="page">
      <PageHeader title={t('Loans')} left={<IconButton icon={ArrowLeft} label={t('Back')} onClick={() => nav('/more')} flip />} />
      {/* 6.1.0 (owner's pick): the two sides as tanks, each full when nothing is paid back and empty when all of it is */}
      <div className="tanks loan-sides" role="tablist" aria-label={t('Loans')}>
        {[true, false].map((mine) => {
          const all = balances(data.loans, mine);
          const lent = all.reduce((s, p) => s + p.principal, 0);
          const back = all.reduce((s, p) => s + p.repaid, 0);
          const left = outstanding(data.loans, mine); // overpaid people don't lower the total
          return (
            <button key={String(mine)} type="button" role="tab" aria-selected={borrowed === mine} className="tank" onClick={() => setBorrowed(mine)}>
              <TankFace
                name={<strong>{mine ? t('You owe') : t('Owed to you')}</strong>}
                main={fmt(left)}
                sub={
                  lent === 0
                    ? mine ? t('Nothing borrowed') : t('Nothing lent')
                    : left === 0
                      ? t('All paid back')
                      : mine
                        ? t('{a} of {b} paid back', { a: fmt(back), b: fmt(lent) })
                        : t('{a} of {b} received', { a: fmt(back), b: fmt(lent) })
                }
                level={lent > 0 ? left / lent : 0}
                drains
              />
            </button>
          );
        })}
      </div>

      <SectionTitle
        trailing={<AddButton onClick={() => setForm({})} title={borrowed ? t('Add money you borrowed') : t('Add money you lent')} />}
      >
        {t('People')}
      </SectionTitle>
      {people.length === 0 && (
        <Empty text={borrowed ? t('You have not borrowed anything.') : t('You have not lent anything.')} icon={HandCoins} art="wallet" />
      )}
      {people.length > 0 && active.length === 0 && (
        <p className="all-settled">
          <CheckCircle2 size={18} aria-hidden="true" /> {borrowed ? t('Everything you borrowed is paid back.') : t('Everyone has paid you back.')}
        </p>
      )}
      <MotionList className="people" resetKey={String(borrowed)}>
        {active.map((p) => (
          <button key={p.name.toLowerCase()} data-motion-key={p.name.toLowerCase()} type="button" className="person" onClick={() => setPerson(p.name)}>
            <span className="person-top">
              <strong><bdi>{p.name}</bdi></strong>
              <span className="txn-amount">{fmt(p.owed)}</span>
            </span>
            <span className="person-sub">
              {p.repaid === 0
                ? borrowed ? t('Nothing paid back yet') : t('Nothing received yet')
                : borrowed
                  ? t('{a} of {b} paid back', { a: fmt(p.repaid), b: fmt(p.principal) })
                  : t('{a} of {b} received', { a: fmt(p.repaid), b: fmt(p.principal) })}
            </span>
            <span className="thin-line" aria-hidden="true">
              <i style={{ width: `${(p.repaid / p.principal) * 100}%` }} />
            </span>
          </button>
        ))}
      </MotionList>
      {settled.length > 0 && (
        <details className="settled-list">
          <summary>
            <span className="grow">{t('Settled')}</span>
            <span className="settled-count">{settled.length}</span>
            <ChevronDown size={18} className="settled-chev" aria-hidden="true" />
          </summary>
          <div className="list">
            {settled.map((p) => (
              <div key={p.name.toLowerCase()} className="list-item">
                <button type="button" className="list-row grow settled-row" onClick={() => setPerson(p.name)}>
                  <strong className="big-name">{p.name}</strong>
                  <span className="paid-back">
                    <CheckCircle2 size={16} aria-hidden="true" />
                    {lastDate(p.name) ? t('Paid back · {date}', { date: shortDate(lastDate(p.name)) }) : t('Paid back')}
                  </span>
                  <span className="tiny mute block">{borrowed ? t('Borrowed {a}, all paid back', { a: fmt(p.principal) }) : t('Lent {a}, all received back', { a: fmt(p.principal) })}</span>
                </button>
                <DeleteButton label={t('Remove {name}', { name: p.name })} onClick={() => removePerson(p.name)} />
              </div>
            ))}
          </div>
        </details>
      )}
      {people.length > 0 && <p className="tiny mute">{t('Tap a person to rename them or add an entry for them.')}</p>}
      {!nothing && <SectionTitle trailing={<AddButton onClick={() => setForm({})} title={t('Add a loan entry')} />}>{t('History')}</SectionTitle>}
      {!nothing && history.length === 0 && <Empty text={t('Nothing logged yet.')} />}
      <div className="ledger">
        {groupByDay(history).map(([day, entries]) => (
          <section key={day} className="ledger-day" aria-label={shortDate(day)}>
            <h3 className="day-mark">
              <DayMark iso={day} withMonth />
            </h3>
            <div className="list">{entries.map(row)}</div>
          </section>
        ))}
      </div>

      <Sheet open={!!form} onClose={() => setForm(null)} title={form?.edit ? t('Edit loan entry') : t('Add loan entry')}>
        {form && (
          <LoanForm borrowedDefault={borrowed} personDefault={form.person} edit={form.edit} onDone={() => setForm(null)} />
        )}
      </Sheet>
      <Sheet open={!!person} onClose={() => setPerson(null)} title={person ?? ''}>
        {person && (
          <PersonForm
            name={person}
            borrowed={borrowed}
            onAddEntry={() => {
              setForm({ person });
              setPerson(null);
            }}
            onDone={() => setPerson(null)}
          />
        )}
      </Sheet>
    </div>
  );
}

/** Rename a person (fixes typos, merges duplicates) or remove them with every entry. */
function PersonForm({ name, borrowed, onAddEntry, onDone }: { name: string; borrowed: boolean; onAddEntry: () => void; onDone: () => void }) {
  const { refresh } = useApp();
  const undoDelete = useUndoDelete();
  const [newName, setNewName] = useState(name);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const to = newName.trim();
    if (!to) return setErr(t('Enter a name.'));
    if (to === name) return onDone();
    setBusy(true);
    try {
      await api('/loan-people', 'PUT', { borrowed, from: name, to });
      await refresh();
      onDone();
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };

  const remove = async () => {
    if (await undoDelete(`/loan-people?borrowed=${borrowed}&name=${encodeURIComponent(name)}`, t('{name} removed.', { name }))) onDone();
  };

  return (
    <form onSubmit={submit} className="form">
      <Field label={t('Name')} hint={t('Renaming changes every entry for this person. Use an existing name to merge two people.')}>
        <input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={60} />
      </Field>
      <FormError text={err} />
      <SaveButton label={t('Save name')} busy={busy} />
      <button type="button" className="btn tonal block" onClick={onAddEntry}>
        <Plus size={18} /> {t('Add entry for {name}', { name })}
      </button>
      <button type="button" className="btn text danger-text block" onClick={remove}>
        {t('Remove {name}', { name })}
      </button>
    </form>
  );
}

function LoanForm({ borrowedDefault, personDefault, edit, onDone }: { borrowedDefault: boolean; personDefault?: string; edit?: LoanEntry; onDone: () => void }) {
  const { data, month, refresh, user, startDay } = useApp();
  const { confirm } = useOverlay();
  const [borrowed, setBorrowed] = useState(edit?.borrowed ?? borrowedDefault);
  const [repayment, setRepayment] = useState(edit?.repayment ?? false);
  const [person, setPerson] = useState(edit?.person ?? personDefault ?? '');
  const [amount, setAmount] = useState(edit ? plain(edit.amount) : '');
  const [note, setNote] = useState(edit?.note ?? '');
  const [date, setDate] = useState(edit?.date ?? defaultDate(month, startDay));
  const accounts = useAccounts();
  const [account, setAccount] = useState<number | null>(() => (edit ? (edit.accountId ?? null) : defaultAccountId(user, accounts)));
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const friendList = useFriends().data?.friends ?? [];
  const [friendId, setFriendId] = useState<number | null>(null);
  const linkedTo = edit?.linked ? edit.person : friendId ? person : null;
  const friendNames = new Set(friendList.map((f) => f.username.toLowerCase()));
  const names = [...new Set((data?.loans ?? []).filter((l) => l.borrowed === borrowed && !l.linked).map((l) => l.person.trim()))].filter(
    (n) => !friendNames.has(n.toLowerCase()),
  );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const name = person.trim();
    const v = parseMoney(amount);
    if (!name) return setErr(t("Enter the person's name."));
    if (v === null || v <= 0) return setErr(t('Enter an amount greater than 0.'));
    setBusy(true);
    try {
      const body = { date, person: name, borrowed, repayment, amount: v, note: note.trim(), accountId: account, ...(friendId && !edit ? { friendId } : {}) };
      const ok = await saveWithConfirm(edit ? `/loans/${edit.id}` : '/loans', edit ? 'PUT' : 'POST', body, confirm);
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
        value={borrowed ? 'owe' : 'owed'}
        onChange={(v) => setBorrowed(v === 'owe')}
        options={[
          { value: 'owe', label: t('I owe') },
          { value: 'owed', label: t('Owed to me') },
        ]}
      />
      <Segmented
        value={repayment ? 'back' : 'out'}
        onChange={(v) => setRepayment(v === 'back')}
        options={[
          { value: 'out', label: borrowed ? t('I borrowed') : t('I lent') },
          { value: 'back', label: borrowed ? t('I paid back') : t('They paid me') },
        ]}
      />
      <Field big label={t('Amount')}>
        <MoneyInput value={amount} onChange={setAmount} suffix={user.currency} />
      </Field>
      <Field
        icon="person"
        label={borrowed ? t('Lender') : t('Borrower')}
        hint={linkedTo ? t('Linked to {name} on Masrofy: they see this loan too.', { name: linkedTo }) : undefined}
      >
        <input className="input" value={person} onChange={(e) => (setPerson(e.target.value), setFriendId(null))} maxLength={60} disabled={!!edit?.linked} />
      </Field>
      {/* 3.0.0: friends on Masrofy first: picking one makes it a loan they see too */}
      {!edit && friendList.length > 0 && (
        <div className="chips wrap" role="group" aria-label={t('Friends on Masrofy')}>
          {friendList.map((f) => (
            <button
              type="button"
              key={f.userId}
              className={`chip ${friendId === f.userId ? 'on' : ''}`}
              aria-pressed={friendId === f.userId}
              onClick={() => (friendId === f.userId ? setFriendId(null) : (setFriendId(f.userId), setPerson(f.username)))}
            >
              <Users size={14} aria-hidden="true" /> {f.username}
            </button>
          ))}
        </div>
      )}
      {names.length > 0 && (
        <div className="chips wrap">
          {names.map((n) => (
            <button type="button" key={n} className="chip" onClick={() => setPerson(n)}>
              {n}
            </button>
          ))}
        </div>
      )}
      <Field icon="note" label={t('Note (optional)')}>
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
      </Field>
      {/* Money comes in when I borrow or they pay me back; it goes out when I lend or pay back */}
      <AccountPicker value={account} onChange={setAccount} incoming={borrowed !== repayment} />
      <Field icon="calendar" label={t('Date')}>
        <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required />
      </Field>
      <FormError text={err} />
      <SaveButton label={edit ? t('Save changes') : t('Add')} busy={busy} />
    </form>
  );
}
