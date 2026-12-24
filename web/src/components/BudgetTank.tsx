import type { ReactNode } from 'react';
import { alertLevel, rowLeft, rowMet, rowNoPlan, rowOver, rowUnplanned, type BudgetRow } from '../domain/calc';
import { wholeUnits } from '../domain/money';
import { t } from '../i18n';
import { useApp } from '../state';
import { CategoryIcon } from './CategoryIcon';
import { useUncovered } from './covered';
import { GoalTank } from './GoalTank';
import { COLORS } from './ui';

/**
 * 6.0.0 (owner's pick): a category's budget as a tank of water. It is full at the start of the month and drops as you
 * spend, like Home; over budget it is empty and says by how much. The savings and loan plans fill up instead.
 */
export function BudgetTank({
  r: row,
  onClick,
  pace: paceNow,
}: {
  r: BudgetRow;
  onClick: () => void;
  /** Where spending "should" be by today (the dashed line) and how far over it is heading (0 = on track). */
  pace?: { expectedShare: number; overBy: number } | null;
}) {
  const { fmt, data } = useApp();
  // Its words and its water change together, once the sheet that changed them is out of the way
  const { r, pace } = useUncovered({ r: row, pace: paceNow });
  const cat = r.catId === null ? undefined : data?.categories.find((c) => c.id === r.catId);
  const left = rowLeft(r);
  const alert = alertLevel(r);
  const over = rowOver(r);
  const none = rowUnplanned(r) || rowNoPlan(r) || r.planned === 0;

  let main: string;
  let sub: ReactNode;
  let level = 0;
  if (none) {
    main = r.actual > 0 ? t('{amount} spent', { amount: fmt(r.actual) }) : t('No plan');
    if (r.isGoal && r.actual > 0) main = t('{amount} done', { amount: fmt(r.actual) });
    sub = <span className="set-budget">{r.isGoal ? t('Set a plan') : t('Set a budget')}</span>;
  } else if (r.isGoal) {
    level = r.actual / r.planned;
    main = rowMet(r) ? t('Goal met') : r.name === 'Savings' ? t('{amount} to save', { amount: fmt(left) }) : t('{amount} to pay back', { amount: fmt(left) });
    sub = t('{a} of {b}', { a: fmt(r.actual), b: fmt(r.planned) });
  } else {
    level = left / r.planned;
    main = over ? t('{amount} over', { amount: fmt(-left) }) : t('{amount} left', { amount: fmt(left) });
    sub = `${t('of {amount}', { amount: fmt(r.planned) })}${r.carried ? ` · ${t('{amount} carried over', { amount: fmt(r.carried) })}` : ''}`;
  }

  return (
    <button type="button" className={`tank ${over ? 'is-over' : ''}`} onClick={onClick}>
      <span className="tank-text">
        <span className="row-name">
          {cat && (cat.icon || cat.color) && <CategoryIcon cat={cat} fallbackColor={COLORS.accent} size={15} />}
          {/* "Savings" / "Loan repayments" are built-in rows: translate; category names are the user's own */}
          <strong>{r.catId === null ? t(r.name) : <bdi>{r.name}</bdi>}</strong>
        </span>
        <span key={main} className="tank-main">{main}</span>
        <span className="tank-sub">{sub}</span>
        {alert === 'warn' && <span className="tank-note">{t('Almost used up')}</span>}
        {alert === 'full' && <span className="tank-note">{t('Used up')}</span>}
        {pace && pace.overBy > 0 && alert !== 'full' && (
          <span className="tank-note pace-note">{t('On pace to go over by about {amount}', { amount: fmt(wholeUnits(pace.overBy)) })}</span>
        )}
      </span>
      <span className="tank-glass">
        <GoalTank progress={level} className={none || r.isGoal ? '' : 'drains'} />
        {/* On the same scale as the water's edge (GoalTank): 8px down when full, at the floor when empty */}
        {pace && !over && <i className={`pace-mark ${level > 1 - pace.expectedShare ? 'in-water' : ''}`} style={{ top: `calc((100% - 8px) * ${pace.expectedShare.toFixed(3)} + 8px)` }} aria-hidden="true" />}
      </span>
      {pace && !over && (
        <span className="sr-only">
          {t('{used}% used; by today an even pace would be {expected}%', {
            used: Math.round((r.actual / r.planned) * 100),
            expected: Math.round(pace.expectedShare * 100),
          })}
        </span>
      )}
    </button>
  );
}
