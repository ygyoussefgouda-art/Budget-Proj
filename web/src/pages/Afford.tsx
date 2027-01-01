import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAccounts } from '../components/AccountPicker';
import { GoalTank } from '../components/GoalTank';
import { Sheet, useOverlay } from '../components/Overlays';
import { usePlanned } from '../components/Planned';
import { useWishes, wishesKey } from '../components/Wishes';
import { Field, FormError, IconButton, MoneyInput, MotionList, OtherMonth, PageHeader, SaveButton, SectionTitle, Segmented } from '../components/ui';
import { dailyAllowance, monthOf, type Expense } from '../domain/calc';
import { evalMoney, parseMoney, plain, wholeUnits } from '../domain/money';
import { judge, plusDays, WAIT_CHOICES, waiting, type Verdict, type Wish } from '../domain/wishes';
import { t } from '../i18n';
import { dayMonth, monthLabel, shortDate, thisMonth, todayIso, useApp } from '../state';
import { ExpenseForm } from './Expenses';

const waitLabel = (d: number) => (d === 0 ? t('No wait') : d === 1 ? t('1 day') : d === 7 ? t('1 week') : d === 30 ? t('1 month') : t('{n} days', { n: d }));

/**
 * 6.1.0 "Can I afford it?" (owner: "I set a number and it tells me if I can afford it right now"), in place of the
 * Wishlist (4.1.5). A tank holds what is left of this month; the water drops to what would be left after the price
 * being typed. What people had on their wishlist stays under it as "Saved for later": tap one to check it again.
 */
export default function Afford() {
  const nav = useNavigate();
  const { summary, data, fmt, month, setMonth, startDay, refresh, user } = useApp();
  const { toast, confirm } = useOverlay();
  const qc = useQueryClient();
  const list = useWishes();
  const wishes = list.data?.wishes ?? [];
  const plans = usePlanned().data?.planned ?? [];
  const accounts = useAccounts();
  const [text, setText] = useState('');
  const [pickedId, setPickedId] = useState<number | null>(null);
  const [form, setForm] = useState<{ edit?: Wish; price?: number } | null>(null);
  const [goal, setGoal] = useState<number | null>(null);
  const [buying, setBuying] = useState<{ price: number; wish?: Wish } | null>(null);

  const today = todayIso();
  const now = thisMonth(startDay);
  // Only this month's numbers say anything about buying it now.
  const current = month === now;
  const left = current && summary && summary.income > 0 ? summary.moneyLeft : null;
  const planned = plans.filter((p) => p.date > today && monthOf(p.date, startDay) === now).reduce((s, p) => s + p.amount, 0);
  const free = (left ?? 0) - planned;
  const price = Math.max(0, (text.trim() ? evalMoney(text) : 0) ?? 0);
  const v = left === null || price === 0 ? null : judge(price, left, planned, data?.budget.savePlan ?? 0);
  // The saved wish on trial, until another price is typed
  const wish = wishes.find((w) => w.id === pickedId && w.price === price);
  const thinking = !!wish && waiting(wish, today);
  const total = accounts.reduce((s, a) => s + a.balance, 0);
  const perDay = (x: number) => dailyAllowance(x, today, month, startDay, user.spendDays);

  const pick = (w: Wish) => {
    setPickedId(w.id);
    setText(plain(w.price));
    window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const clear = () => (setText(''), setPickedId(null));
  const remove = async (w: Wish) => {
    await api(`/wishes/${w.id}`, 'DELETE');
    await qc.invalidateQueries({ queryKey: wishesKey });
  };
  const drop = async (w: Wish) => {
    if (!(await confirm(t('Remove "{name}"?', { name: w.name }), t('It comes off your saved list.')))) return;
    try {
      await remove(w);
      clear();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  /** Throws, so the form asking for a name can show why. */
  const makeGoal = async (name: string, target: number, w?: Wish) => {
    const g = await api<{ id: number }>('/goals', 'POST', { name, target });
    if (w) await remove(w);
    await refresh();
    toast(t('"{name}" is a savings goal now.', { name }));
    nav(`/savings/${g.id}`);
  };
  const saveFor = () => {
    if (!wish) return setGoal(price);
    void makeGoal(wish.name, wish.price, wish).catch((e: Error) => toast(e.message));
  };

  const buy = (main: boolean) => (
    <button type="button" className={`btn ${main ? 'primary' : 'tonal'}`} onClick={() => setBuying({ price, wish })}>
      {t('Bought it')}
    </button>
  );
  const save = (main: boolean) => (
    <button type="button" className={`btn ${main ? 'primary' : 'tonal'}`} onClick={saveFor}>
      {t('Save for it')}
    </button>
  );
  const keep = (look: string) => (
    <button type="button" className={`btn ${look}`} onClick={() => setForm({ price })}>
      {t('Keep for later')}
    </button>
  );
  const fits = !!v && v.kind !== 'later';

  return (
    <div className="page">
      <PageHeader title={t('Can I afford it?')} left={<IconButton icon={ArrowLeft} label={t('Back')} onClick={() => nav('/more')} flip />} />
      {!current && <OtherMonth month={monthLabel(month)} onBack={() => setMonth(now)} />}
      {current && summary && left === null && (
        <p className="small mute">
          {t('Add your monthly income first, so there is something to compare with.')} <Link to="/budget">{t('Go to Budget')}</Link>
        </p>
      )}
      {left !== null && (
        <section className="afford">
          <Field label={t('How much is it?')}>
            <MoneyInput value={text} onChange={setText} suffix={user.currency} autoFocus calc />
          </Field>
          <div className={`tank afford-tank is-${v?.kind ?? 'idle'}`}>
            <span className="tank-text" aria-live="polite">
              {wish && <span className="row-name"><strong><bdi>{wish.name}</bdi></strong></span>}
              <span className="afford-say">{v ? sayIt(v) : fmt(free)}</span>
              <span className="tank-sub">{v ? why(v, fmt) : planned > 0 ? t('left after what you planned') : t('left this month')}</span>
            </span>
            {/* Full with nothing typed; empty when the price takes it all */}
            <GoalTank progress={free <= 0 ? 0 : v ? (free - price) / free : 1} />
          </div>
          {v && (
            <>
              {/* What it does to the days still to come */}
              {v.kind === 'now' && perDay(free) && (
                <p className="small">{t(perDay(free)!.calendarDays === 1 ? '{a} for today, instead of {b}.' : '{a} a day until {date}, instead of {b}.', { a: fmt(wholeUnits(perDay(v.after)!.perDay)), b: fmt(wholeUnits(perDay(free)!.perDay)), date: dayMonth(perDay(free)!.until) })}</p>
              )}
              {v.kind === 'later' && total >= price && <p className="small">{t('Your accounts have enough, but it would take you over this month’s budget.')}</p>}
              {v.kind === 'later' && v.months !== null && (
                <p className="small">{v.months === 1 ? t('About 1 month of your saving plan.') : t('About {n} months of your saving plan.', { n: v.months })}</p>
              )}
              {thinking && <p className="small mute">{t('Thinking it over until {date}', { date: shortDate(wish.waitUntil!) })}</p>}
              <div className="grid2">
                {thinking ? <>{save(true)}</> : fits ? <>{buy(true)}{save(false)}</> : <>{save(true)}{wish ? buy(false) : keep('tonal')}</>}
              </div>
              {wish ? (
                <div className="grid2">
                  <button type="button" className="btn text" onClick={() => setForm({ edit: wish })}>{t('Edit')}</button>
                  <button type="button" className="btn text danger-text" onClick={() => void drop(wish)}>{t('Remove')}</button>
                </div>
              ) : fits && keep('text block')}
            </>
          )}
        </section>
      )}

      {wishes.length > 0 && (
        <>
          <SectionTitle>{t('Saved for later')}</SectionTitle>
          <MotionList className="list wishes">
            {wishes.map((w) => (
              <div key={w.id} data-motion-key={w.id} className="list-item wish">
                <button type="button" className="list-main" disabled={left === null} aria-pressed={wish?.id === w.id} onClick={() => pick(w)}>
                  <span className="grow">
                    <span className="txn-title"><bdi>{w.name}</bdi></span>
                    <span className="tiny mute block">
                      {waiting(w, today) ? t('Decide on {date}', { date: shortDate(w.waitUntil!) }) : left !== null && sayIt(judge(w.price, left, planned, 0))}
                      {w.note && <> · <bdi>{w.note}</bdi></>}
                    </span>
                  </span>
                  <span className="txn-amount">{fmt(w.price)}</span>
                </button>
              </div>
            ))}
          </MotionList>
        </>
      )}

      <Sheet open={!!form} onClose={() => setForm(null)} title={form?.edit ? t('Edit') : t('Keep for later')}>
        {form && <WishForm key={form.edit?.id ?? 'new'} edit={form.edit} startPrice={form.price} onDone={() => (setForm(null), clear())} />}
      </Sheet>
      <Sheet open={goal !== null} onClose={() => setGoal(null)} title={t('Save for it')}>
        {goal !== null && <GoalName price={goal} onSave={(name) => makeGoal(name, goal)} />}
      </Sheet>
      <Sheet open={!!buying} onClose={() => setBuying(null)} title={t('Add expense')} askFirst>
        {buying && (
          <ExpenseForm
            copy={{ id: -(buying.wish?.id ?? 1), date: today, categoryId: 0, description: buying.wish?.name ?? '', amount: buying.price } as Expense}
            onDone={() => {
              const w = buying.wish;
              setBuying(null);
              clear();
              if (w) void remove(w).catch(() => undefined);
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

const sayIt = (v: Verdict) => (v.kind === 'now' ? t('Yes, you can') : v.kind === 'tight' ? t('Only if you skip a plan') : t('Not right now'));
const why = (v: Verdict, fmt: (n: number) => string) =>
  v.kind === 'now'
    ? t('{amount} left after', { amount: fmt(v.after) })
    : v.kind === 'tight'
      ? t('You would be {amount} short for what you planned', { amount: fmt(v.short) })
      : t('{amount} more than you have left this month', { amount: fmt(v.short) });

/** A price on its own needs a name before it can be a savings goal. */
function GoalName({ price, onSave }: { price: number; onSave: (name: string) => Promise<void> }) {
  const { fmt } = useApp();
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!name.trim()) return setErr(t('What is it?'));
    setBusy(true);
    try {
      await onSave(name.trim());
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="form">
      <Field icon="note" label={t('What is it?')} hint={t('It becomes a savings goal of {amount}.', { amount: fmt(price) })}>
        <input className="input" value={name} autoFocus onChange={(e) => setName(e.target.value)} maxLength={60} placeholder={t('e.g. Headphones')} />
      </Field>
      <FormError text={err} />
      <SaveButton label={t('Save for it')} busy={busy} />
    </form>
  );
}

function WishForm({ edit, startPrice, onDone }: { edit?: Wish; startPrice?: number; onDone: () => void }) {
  const { user } = useApp();
  const qc = useQueryClient();
  const [name, setName] = useState(edit?.name ?? '');
  const [price, setPrice] = useState(edit ? plain(edit.price) : startPrice ? plain(startPrice) : '');
  const [note, setNote] = useState(edit?.note ?? '');
  // An edit keeps its date unless another wait is picked.
  const [wait, setWait] = useState<string>(edit ? 'keep' : '0');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const p = parseMoney(price);
    if (!name.trim()) return setErr(t('What is it?'));
    if (p === null || p <= 0) return setErr(t('Enter a price greater than 0.'));
    const waitUntil = wait === 'keep' ? (edit?.waitUntil ?? null) : wait === '0' ? null : plusDays(todayIso(), Number(wait));
    setBusy(true);
    try {
      await api(edit ? `/wishes/${edit.id}` : '/wishes', edit ? 'PUT' : 'POST', { name: name.trim(), price: p, note: note.trim(), waitUntil });
      await qc.invalidateQueries({ queryKey: wishesKey });
      onDone();
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };

  const options = WAIT_CHOICES.filter((d) => d !== 30).map((d) => ({ value: String(d), label: waitLabel(d) }));
  if (edit) options.unshift({ value: 'keep', label: edit.waitUntil && edit.waitUntil > todayIso() ? shortDate(edit.waitUntil) : t('Done') });

  return (
    <form onSubmit={submit} className="form">
      <Field big label={t('Price')}>
        <MoneyInput value={price} onChange={setPrice} suffix={user.currency} calc />
      </Field>
      <Field icon="note" label={t('What is it?')}>
        <input className="input" value={name} autoFocus={!edit} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder={t('e.g. Headphones')} />
      </Field>
      <Field icon="note" label={t('Note (optional)')}>
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
      </Field>
      <div className="field">
        <span className="field-label">{t('Think it over for')}</span>
        <Segmented value={wait} onChange={setWait} options={options} />
        <span className="field-hint">{t('"Bought it" shows once the wait is over.')}</span>
      </div>
      <FormError text={err} />
      <SaveButton label={t('Save')} busy={busy} />
    </form>
  );
}
