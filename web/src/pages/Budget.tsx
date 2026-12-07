import { CopyPlus, MoreVertical, Pencil } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '../api';
import { CategoryForm, SettingsForm, useRemoveCategory } from '../components/BudgetForms';
import { useOverlay, Sheet } from '../components/Overlays';
import { BudgetAlerts, BudgetRowTile, MonthBar } from '../components/rows';
import { AddButton, Card, COLORS, DeleteButton, Empty, KV, MotionList, PageHeader, SectionTitle } from '../components/ui';
import { rowNoPlan, type Category } from '../domain/calc';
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
  const removeCategory = useRemoveCategory();
  if (!data || !s) return null;
  const b = data.budget;
  const catRows = s.rows.filter((r) => r.catId !== null);
  const goalRows = s.rows.filter((r) => r.catId === null);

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

  return (
    <div className="page">
      <PageHeader
        title={t('Budget')}
        right={
          <MoreMenu open={menu} setOpen={setMenu}>
            <button role="menuitem" onClick={copyPrev}>
              {t('Copy from previous month')}
            </button>
            <button role="menuitem" onClick={clearPlans}>
              {t('Set category budgets to 0')}
            </button>
          </MoreMenu>
        }
      />
      <MonthBar />
      <BudgetAlerts rows={s.rows} readOnView />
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

      <BudgetSplit />

      <Card onClick={() => setSettingsOpen(true)}>
        <div className="section-title">
          <h2>{t('Income & plans')}</h2>
          <span className="edit-hint">
            <Pencil size={14} /> {t('Edit')}
          </span>
        </div>
        <KV k={t('Monthly income')} v={fmt(b.income)} />
        <KV k={t('Monthly saving plan')} v={fmt(b.savePlan)} />
        <KV k={t('Monthly loan repayment plan')} v={fmt(b.loanPlan)} />
      </Card>

      <Card>
        <SectionTitle trailing={<AddButton onClick={() => setCatForm({})} title={t('Add a spending category')} />}>
          {t('Spending categories')}
        </SectionTitle>
        {catRows.length === 0 && <Empty text={t('No categories yet. Add your first one.')} />}
        {/* 3.6.9 (critique): spending without a budget is said once, quietly, instead of as red "over budget" alarms */}
        {(() => {
          const n = catRows.filter(rowNoPlan).length;
          return n > 0 ? (
            <p className="tiny mute no-plan-note">
              {n === 1
                ? t('1 category has spending but no budget yet. Tap it to set one.')
                : t('{n} categories have spending but no budget yet. Tap one to set it.', { n })}
            </p>
          ) : null;
        })()}
        <MotionList className="cat-rows">
        {catRows.map((r) => {
          const cat = data.categories.find((c) => c.id === r.catId);
          return (
            <div key={r.catId} data-motion-key={r.catId ?? 'none'} className="cat-row">
              <BudgetRowTile r={r} onClick={() => setCatForm({ edit: cat })} pace={categoryPace(r, fc?.f ?? null)} />
              {cat && <DeleteButton label={t('Remove {name}', { name: cat.name })} onClick={() => removeCategory(cat)} />}
            </div>
          );
        })}
        </MotionList>
        {catRows.length > 0 && (
          <p className="tiny mute">
            {t('Tap a category to rename it or change its budget.')}
            {/* 3.0.0 Phase E: the pace line on each bar, explained once */}
            {fc?.f.show && catRows.some((r) => r.planned > 0) ? ` ${t('The small line on each bar marks where you’d be today if you spent evenly.')}` : ''}
          </p>
        )}
      </Card>

      <Card>
        <SectionTitle>{t('Savings & loans')}</SectionTitle>
        {goalRows.map((r) => (
          <BudgetRowTile key={r.name} r={r} onClick={() => setSettingsOpen(true)} />
        ))}
      </Card>

      <Card>
        <KV k={t('Planned total')} v={fmt(s.plannedTotal)} />
        <KV k={t('Spent, saved & repaid')} v={fmt(s.actualTotal)} />
        <KV k={t('Unallocated income')} v={fmt(s.unallocated)} color={s.unallocated < 0 ? COLORS.red : undefined} />
        <hr />
        <KV k={t('Money left')} v={fmt(s.moneyLeft)} color={s.moneyLeft < 0 ? COLORS.red : COLORS.accent} bold />
      </Card>

      <Sheet open={settingsOpen} onClose={() => setSettingsOpen(false)} title={`${t('Income & plans')} · ${monthLabel(month)}`}>
        {settingsOpen && <SettingsForm onDone={() => setSettingsOpen(false)} />}
      </Sheet>
      <Sheet open={!!catForm} onClose={() => setCatForm(null)} title={catForm?.edit ? t('Edit category') : t('New category')}>
        {catForm && <CategoryForm edit={catForm.edit} onDone={() => setCatForm(null)} />}
      </Sheet>
    </div>
  );
}

/**
 * 4.2.0 rework: the month's income as one bar, split into category budgets, savings & loan plans and what is not
 * planned yet (or how far the plan goes over the income). Hidden until there is an income.
 */
function BudgetSplit() {
  const { summary: s, fmt } = useApp();
  if (!s || s.income <= 0) return null;
  const goals = s.rows.filter((r) => r.catId === null).reduce((sum, r) => sum + r.planned, 0);
  const cats = Math.max(0, s.plannedTotal - goals);
  const free = s.unallocated;
  const whole = Math.max(s.income, cats + goals);
  const pct = (v: number) => `${(Math.max(0, v) / whole) * 100}%`;
  const parts = [
    { key: 'cats', label: t('Category budgets'), value: cats, color: 'var(--accent-text)' },
    { key: 'goals', label: t('Savings & loans'), value: goals, color: 'var(--highlight)' },
    free >= 0
      ? { key: 'free', label: t('Not planned yet'), value: free, color: 'var(--card2)' }
      : { key: 'over', label: t('Over your income'), value: -free, color: 'var(--red)' },
  ];
  const title = t('Where your {amount} goes', { amount: fmt(s.income) });
  return (
    <section className="budget-split" aria-label={title}>
      <div className="small mute">{title}</div>
      <div className="split-bar" aria-hidden="true">
        {parts.filter((p) => p.key !== 'over' && p.value > 0).map((p) => (
          <span key={p.key} className={`split-${p.key}`} style={{ width: pct(p.value), background: p.color }} />
        ))}
      </div>
      <ul className="split-legend">
        {parts.map((p) => (
          <li key={p.key} className={p.key === 'over' ? 'is-over' : undefined}>
            <span className={`split-dot split-${p.key}`} style={{ background: p.color }} aria-hidden="true" />
            <span className="grow">{p.label}</span>
            <strong>{fmt(p.value)}</strong>
          </li>
        ))}
      </ul>
    </section>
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
        <dd>{t('Give each category the most you want to spend on it this month. A category without a budget just shows what you spent.')}</dd>
        <dt>{t('Unallocated income')}</dt>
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
