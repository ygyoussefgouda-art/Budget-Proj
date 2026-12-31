import { useRef } from 'react';
import { SMALL_LINES } from '../domain/tide';
import { useAway } from '../motion';
import { useUncovered } from './covered';
import { Waves } from './Waves';

/**
 * 5.7.0 (owner's pick): a savings goal as a small tank of the same water as Home, filled to the share saved. It rises
 * when money goes in, once the sheet is closed. Decoration only: the percentage is always written next to it.
 */
export function GoalTank({ progress, className = '' }: { progress: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const away = useAway(ref);
  const p = Math.max(0, Math.min(1, useUncovered(progress)));
  return (
    <span ref={ref} className={`goal-tank ${className} ${away ? 'is-away' : ''}`} aria-hidden="true">
      {/* The wave's middle is 14px down its picture; even a full tank keeps its edge in view */}
      <span className="goal-water" style={{ transform: p > 0 ? `translateY(calc((100% - 8px) * ${(1 - p).toFixed(4)} - 6px))` : 'translateY(calc(100% + 12px))' }}>
        <Waves lines={SMALL_LINES} />
      </span>
    </span>
  );
}
