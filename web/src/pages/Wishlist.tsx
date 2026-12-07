import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Gift, Hourglass, PiggyBank } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { Sheet, useOverlay } from '../components/Overlays';
import { useWishes, wishesKey } from '../components/Wishes';
import { AddButton, COLORS, DeleteButton, Empty, Field, FormError, IconButton, MoneyInput, PageHeader, SaveButton, SectionTitle, Segmented, tint } from '../components/ui';
import type { Expense } from '../domain/calc';
import { parseMoney, plain } from '../domain/money';
import { canAfford, plusDays, WAIT_CHOICES, waiting, type Wish } from '../domain/wishes';
import { t } from '../i18n';
import { shortDate, thisMonth, todayIso, useApp } from '../state';
import { ExpenseForm } from './Expenses';


const waitLabel = (d: number) => (d === 0 ? t('No wait') : d === 1 ? t('1 day') : d === 7 ? t('1 week') : d === 30 ? t('1 month') : t('{n} days', { n: d }));

/**
 * 4.1.5 "Can I afford it?" (owner picked it): things you want, with a price. Each says whether this month's
 * budget can take it, or what's missing and how long the saving plan needs. An optional wait gives a few days
 * to think it over. "Bought it" opens Add expense filled in; "Save for it" makes it a savings goal.
 */
export default function Wishlist() {
  const nav = useNavigate();
  const { summary, data, fmt, month, startDay, refresh } = useApp();
  const { toast, confirm } = useOverlay();
  const qc = useQueryClient();
  const list = useWishes();
  const wishes = list.data?.wishes ?? [];
  const [form, setForm] = useState<{ edit?: Wish } | null>(null);
  const [buying, setBuying] = useState<Wish | null>(null);
  const today = todayIso();
  // Only this month's numbers say anything about buying it now.
  const current = month === thisMonth(startDay);
  const left = current && summary ? summary.moneyLeft : null;
  const savePlan = data?.budget.savePlan ?? 0;

  const remove = async (w: Wish) => {
    await api(`/wishes/${w.id}`, 'DELETE');
    await qc.invalidateQueries({ queryKey: wishesKey });
  };
  const drop = async (w: Wish) => {
    if (!(await confirm(t('Remove "{name}"?', { name: w.name }), t('It comes off your wishlist.')))) return;
    try {
      await remove(w);
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const saveFor = async (w: Wish) => {
    try {
      const g = await api<{ id: number }>('/goals', 'POST', { name: w.name, target: w.price });
      await remove(w);
      await refresh();
      toast(t('"{name}" is a savings goal now.', { name: w.name }));
      nav(`/savings/${g.id}`);
    } catch (e) {
      toast((e as Error).message);
    }
  };

  return (
    <div className="page">
      <PageHeader title={t('Wishlist')} left={<IconButton icon={ArrowLeft} label={t('Back')} onClick={() => nav('/more')} flip />} />
      <SectionTitle trailing={<AddButton onClick={() => setForm({})} title={t('Add something you want')} />}>{t('Things you want')}</SectionTitle>
      {wishes.length > 0 && <p className="small mute">{t('Each one says if this month’s budget can take it. A short wait helps you decide if you still want it.')}</p>}
      {!list.isLoading && wishes.length === 0 && <Empty text={t('Nothing here yet. Add something you want and see if you can afford it.')} icon={Gift} />}
      <div className="list wish-list">
        {wishes.map((w) => {
          const wait = waiting(w, today);
          const a = left === null ? null : canAfford(w.price, left, savePlan);
          return (
            <div key={w.id} className="list-item wish-item">
              <button type="button" className="list-main" onClick={() => setForm({ edit: w })}>
                <span className="avatar" style={{ color: COLORS.accent, background: tint(COLORS.accent, 14) }} aria-hidden="true">
                  <Gift size={18} />
                </span>
                <span className="grow">
                  <span className="txn-title">{w.name}</span>
                  {w.note && <span className="tiny mute block">{w.note}</span>}
                </span>
                <span className="txn-amount">{fmt(w.price)}</span>
              </button>
              <div className="wish-body">
                {wait ? (
                  <p className="wish-line mute">
                    <Hourglass size={14} aria-hidden="true" />
                    <span>{t('Thinking it over until {date}', { date: shortDate(w.waitUntil!) })}</span>
                  </p>
                ) : a?.kind === 'now' ? (
                  <p className="wish-line" style={{ color: COLORS.accent }}>
                    <span>{t('You can buy it now. {amount} would be left this month.', { amount: fmt(a.after) })}</span>
                  </p>
                ) : a?.kind === 'later' ? (
                  <p className="wish-line" style={{ color: COLORS.highlight }}>
                    <span>
                      {t('{amount} more than you have left this month.', { amount: fmt(a.short) })}
                      {a.months !== null &&
                        ` ${a.months === 1 ? t('About 1 month of your saving plan.') : t('About {n} months of your saving plan.', { n: a.months })}`}
                    </span>
                  </p>
                ) : null}
                <div className="wish-actions">
                  {!wait && (
                    <button type="button" className="btn tonal small" onClick={() => setBuying(w)}>
                      {t('Bought it')}
                    </button>
                  )}
                  <button type="button" className="btn text small" onClick={() => saveFor(w)}>
                    <PiggyBank size={15} aria-hidden="true" /> {t('Save for it')}
                  </button>
                  <DeleteButton label={t('Remove {name}', { name: w.name })} onClick={() => drop(w)} />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <Sheet open={!!form} onClose={() => setForm(null)} title={form?.edit ? t('Edit wish') : t('Something you want')}>
        {form && <WishForm key={form.edit?.id ?? 'new'} edit={form.edit} onDone={() => setForm(null)} />}
      </Sheet>
      <Sheet open={!!buying} onClose={() => setBuying(null)} title={t('Add expense')}>
        {buying && (
          <ExpenseForm
            copy={{ id: -buying.id, date: today, categoryId: 0, description: buying.name, amount: buying.price } as Expense}
            onDone={() => {
              const w = buying;
              setBuying(null);
              void remove(w).catch(() => undefined);
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

function WishForm({ edit, onDone }: { edit?: Wish; onDone: () => void }) {
  const { user } = useApp();
  const qc = useQueryClient();
  const [name, setName] = useState(edit?.name ?? '');
  const [price, setPrice] = useState(edit ? plain(edit.price) : '');
  const [note, setNote] = useState(edit?.note ?? '');
  // New wishes start with 3 days to think it over; an edit keeps its date unless another wait is picked.
  const [wait, setWait] = useState<string>(edit ? 'keep' : '3');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const p = parseMoney(price);
    if (!name.trim()) return setErr(t('What do you want?'));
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
      <Field label={t('What do you want?')}>
        <input className="input" value={name} autoFocus={!edit} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder={t('e.g. Headphones')} />
      </Field>
      <Field label={t('Price')}>
        <MoneyInput value={price} onChange={setPrice} suffix={user.currency} calc />
      </Field>
      <Field label={t('Note (optional)')}>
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
