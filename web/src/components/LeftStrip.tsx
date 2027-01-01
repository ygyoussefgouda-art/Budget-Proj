import type { CSSProperties } from 'react';
import { t } from '../i18n';
import { useApp } from '../state';
import { HeroAmount } from './ui';

/**
 * The month as it will stand after this expense: one line of words over a fine line, as long as the share of the income
 * that is left. 6.1.11 (owner's pick "fine line"): the short channel of water looked like a blob when little was left.
 */
export function LeftStrip({ left, income, label }: { left: number; income: number; label: string }) {
  const { fmt } = useApp();
  const share = income > 0 ? Math.max(0, Math.min(1, left / income)) : 0;
  const drawn = share > 0 ? Math.max(0.02, share) : 0; // the last few pounds still show
  return (
    <div className="left-strip">
      <p className={`left-words ${left < 0 ? 'is-over' : ''}`}>
        <strong><HeroAmount text={fmt(Math.abs(left))} /></strong> <span>{label}</span>
      </p>
      <span className="left-line" role="img" aria-label={t('{pct}% of your income left', { pct: Math.round(share * 100) })}>
        <span style={{ '--dry': `${((1 - drawn) * 100).toFixed(2)}%` } as CSSProperties} />
      </span>
    </div>
  );
}
