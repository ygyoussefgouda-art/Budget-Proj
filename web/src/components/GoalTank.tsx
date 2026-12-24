import { useRef } from 'react';
import { WAVE_WIDTH, wavePath } from '../domain/tide';
import { useAway } from '../motion';
import { useUncovered } from './covered';

const EDGE = wavePath(5);
const UNDER = wavePath(3);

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
        <svg className="tide-drift" width={WAVE_WIDTH} height={28} fill="none" style={{ animationDuration: '14s' }}>
          <path className="tide-air" d={`${EDGE}V-8H0z`} />
          <path className="tide-line" d={EDGE} strokeWidth={2.5} />
        </svg>
        <svg className="tide-drift" width={WAVE_WIDTH} height={28} fill="none" style={{ top: 12, opacity: 0.45, animationDuration: '21s', animationDelay: '-7s' }}>
          <path className="tide-line" d={UNDER} strokeWidth={1.8} />
        </svg>
      </span>
    </span>
  );
}
