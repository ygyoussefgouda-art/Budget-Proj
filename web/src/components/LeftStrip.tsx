import type { CSSProperties } from 'react';
import { SMALL_LINES } from '../domain/tide';
import { t } from '../i18n';
import { useApp } from '../state';
import { HeroAmount } from './ui';
import { Waves } from './Waves';

/**
 * 6.1.10 (critique: the water took the best space of Add expense): the month as it will stand after this expense, in one
 * line of words over a thin channel of Home's water, as long as the share of the income that is left.
 */
export function LeftStrip({ left, income, label }: { left: number; income: number; label: string }) {
  const { fmt } = useApp();
  const share = income > 0 ? Math.max(0, Math.min(1, left / income)) : 0;
  return (
    <div className="left-strip">
      <p className={`left-words ${left < 0 ? 'is-over' : ''}`}>
        <strong><HeroAmount text={fmt(Math.abs(left))} /></strong> <span>{label}</span>
      </p>
      <span className="left-channel" role="img" aria-label={t('{pct}% of your income left', { pct: Math.round(share * 100) })}>
        <span className="left-water" style={{ '--dry': `${((1 - share) * 100).toFixed(2)}%` } as CSSProperties}>
          <Waves lines={SMALL_LINES} />
        </span>
      </span>
    </div>
  );
}
