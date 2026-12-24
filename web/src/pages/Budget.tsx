import { ChevronRight, CopyPlus, MoreVertical, Plus } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '../api';
import { useSeenAlerts } from '../alertsSeen';
import { CategoryForm, SettingsForm } from '../components/BudgetForms';
import { BudgetTank } from '../components/BudgetTank';
import { useOverlay, Sheet } from '../components/Overlays';
import { MonthBar } from '../components/rows';
import { Card, COLORS, HeroMoney, KV, MotionList, RollMoney } from '../components/ui';
import { budgetAlerts, type Category } from '../domain/calc';
import { categoryPace } from '../domain/forecast';
import { useForecast } from '../components/Forecast';
import { t } from '../i18n';
import { monthLabel, useApp } from '../state';

/** The "more" menu: opens on tap, closes on a tap outside, on Escape, or after choosing. */
function MoreMenu({ open, setOpen, children }: { open: boolean; setOpen: (v: boolean) => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open, setOpen]);
  return (
    <div className="menu-anchor" ref={ref}>
      <button
        type="button"
        className="icon-btn"
        aria-label={t('More actions')}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <MoreVertical size={22} />
      </button>
      {open && (
        <div className="menu" role="menu">
          {children}
        </div>
      )}
    </div>
  );
}

export default function Budget() {
  const { data, summary: s, fmt, month, refresh, user } = useApp();
  // 3.0.0 Phase B: where each category is heading this month (nothing for other months or without enough data)
  const fc = useForecast();
  const { confirm, toast } = useOverlay();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [catForm, setCatForm] = useState<{ edit?: Category } | null>(null);
  const [menu, setMenu] = useState(false);
  // Opening Budget reads the alerts: each tank says it is nearly empty or over
  const { markRead } = useSeenAlerts(user.id, month);
  const alerts = budgetAlerts(s?.rows ?? []);
  useEffect(() => {
    if (alerts.length) markRead(alerts);
  });
  if (!data || !s) return null;
  const b = data.budget;
  const catRows = s.rows.filter((r) => r.catId !== null);
  const goalRows = s.rows.filter((r) => r.catId === null && (r.planned > 0 || r.actual > 0));

  const copyPrev = async () => {
    setMenu(false);
    const ok = await confirm(
      t('Copy from previous month?'),
      t('This replaces the income, plans and category budgets of {month}.', { month: monthLabel(month) }),
      t('Copy'),
    );
    if (!ok) return;
    try {
      await api(`/budget/${month}/copy-previous`, 'POST');
      await refresh();
      toast(t('Budget copied.'));
    } catch (e) {
      toast((e as Error).message);
    }
  };
  // Empty month: copy without asking (nothing gets replaced).
  const sameAsLast = async () => {
    try {
      await api(`/budget/${month}/copy-previous`, 'POST');
      await refresh();
      toast(t('Budget copied.'));
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const clearPlans = async () => {
    setMenu(false);
    const ok = await confirm(
      t('Clear category budgets?'),
      t('Every category budget for {month} will be set to 0.', { month: monthLabel(month) }),
      t('Clear'),
    );
    if (!ok) return;
    try {
      await api(`/budget/${month}/clear-plans`, 'POST');
      await refresh();
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const plans = (
    <button type="button" className="plans-line" onClick={() => setSettingsOpen(true)}>
      <span>{t('Income & plans')}</span>
      <strong>{b.income > 0 ? fmt(b.income) : t('Set your income')}</strong>
      <ChevronRight size={18} className="flip-rtl mute" aria-hidden="true" />
    </button>
  );

  return (
    <div className="page">
      <header className="page-header home-head">
        <h1 className="sr-only">{t('Budget')}</h1>
        <MonthBar />
        <MoreMenu open={menu} setOpen={setMenu}>
          <button role="menuitem" onClick={copyPrev}>
            {t('Copy from previous month')}
          </button>
          <button role="menuitem" onClick={clearPlans}>
            {t('Set category budgets to 0')}
          </button>
        </MoreMenu>
      </header>

      {(s.income > 0 || s.actualTotal > 0) && (
        <section className="exp-sum budget-left" aria-label={t('Money left')}>
          <div>
            <div className={`exp-sum-value ${s.moneyLeft < 0 ? 'is-over' : ''}`}>
              <HeroMoney value={Math.abs(s.moneyLeft)} format={fmt} />
            </div>
            <div className="exp-sum-label">
              {s.moneyLeft < 0 ? t('Over your {amount} income', { amount: fmt(s.income) }) : t('Left of your {amount} income', { amount: fmt(s.income) })}
            </div>
          </div>
        </section>
      )}
      <BudgetHelp userId={user.id} />

      {data.canCopyPrevious && data.copyFrom && (
        <Card className="copy-card">
          <div className="row gap">
            <CopyPlus size={22} style={{ color: COLORS.accent, flex: 'none' }} aria-hidden="true" />
            <div className="grow">
              <strong className="small block">{t('{month} is empty', { month: monthLabel(month) })}</strong>
              <span className="tiny mute">
                {t('Use the same income, plans and category budgets as {from}.', { from: monthLabel(data.copyFrom) })}
              </span>
            </div>
          </div>
          <button className="btn primary block" style={{ marginTop: 12 }} onClick={sameAsLast}>
            {t('Same as last month')}
          </button>
        </Card>
      )}

      {b.income === 0 && plans}

      <MotionList className="tanks" resetKey={month}>
        {catRows.map((r) => (
          <div key={r.catId} data-motion-key={r.catId ?? 'none'}>
            <BudgetTank r={r} onClick={() => setCatForm({ edit: data.categories.find((c) => c.id === r.catId) })} pace={categoryPace(r, fc?.f ?? null)} />
          </div>
        ))}
        {goalRows.map((r) => (
          <div key={r.name} data-motion-key={r.name}>
            <BudgetTank r={r} onClick={() => setSettingsOpen(true)} />
          </div>
        ))}
        <button type="button" data-motion-key="add" className="tank tank-add" onClick={() => setCatForm({})} title={t('Add a spending category')} aria-label={t('Add a spending category')}>
          <Plus size={22} aria-hidden="true" />
          <span>{t('Add')}</span>
        </button>
      </MotionList>
      {catRows.length === 0 && <p className="small mute tanks-tip">{t('No categories yet. Add your first one.')}</p>}
      {catRows.length > 0 && (
        <p className="tiny mute tanks-tip">
          {t('Tap a tank to change its budget.')}
          {fc?.f.show && catRows.some((r) => r.planned > 0) ? ` ${t('The dashed line is where an even pace would be today.')}` : ''}
        </p>
      )}

      <section className="budget-lines">
        {b.income > 0 && plans}
        <KV k={t('Planned total')} v={<RollMoney value={s.plannedTotal} format={fmt} />} />
        <KV k={t('Spent, saved & repaid')} v={<RollMoney value={s.actualTotal} format={fmt} />} />
        <KV k={s.unallocated < 0 ? t('Planned over your income') : t('Not planned yet')} v={<RollMoney value={Math.abs(s.unallocated)} format={fmt} />} color={s.unallocated < 0 ? COLORS.red : undefined} />
      </section>

      <Sheet open={settingsOpen} onClose={() => setSettingsOpen(false)} title={`${t('Income & plans')} · ${monthLabel(month)}`}>
        {settingsOpen && <SettingsForm onDone={() => setSettingsOpen(false)} />}
      </Sheet>
      <Sheet open={!!catForm} origin={catForm ? String(catForm.edit?.id ?? 'add') : undefined} onClose={() => setCatForm(null)} title={catForm?.edit ? t('Edit category') : t('New category')}>
        {catForm && <CategoryForm edit={catForm.edit} onDone={() => setCatForm(null)} />}
      </Sheet>
    </div>
  );
}

/**
 * 3.6.9 (critique: budgeting words with no help next to them): "How this works", once per account on this phone,
 * on the first visit to Budget. "Got it" hides it for good.
 */
function BudgetHelp({ userId }: { userId: number }) {
  const key = `bm-budget-help:${userId}`;
  const [shown, setShown] = useState(() => {
    try {
      return localStorage.getItem(key) !== '1';
    } catch {
      return false;
    }
  });
  if (!shown) return null;
  const done = () => {
    try {
      localStorage.setItem(key, '1');
    } catch {
      /* private mode: it just shows again next time */
    }
    setShown(false);
  };
  return (
    <Card className="help-note">
      <h2>{t('How this works')}</h2>
      <dl>
        <dt>{t('Category budgets')}</dt>
        <dd>{t('Give each category the most you want to spend on it this month. Its tank starts full and drops as you spend.')}</dd>
        <dt>{t('Not planned yet')}</dt>
        <dd>{t('Income you have not given to a category, savings or loan repayments yet.')}</dd>
        <dt>{t('Money left')}</dt>
        <dd>{t('Your income minus what you spent, saved and repaid this month.')}</dd>
      </dl>
      <button type="button" className="btn block" onClick={done}>
        {t('Got it')}
      </button>
    </Card>
  );
}
