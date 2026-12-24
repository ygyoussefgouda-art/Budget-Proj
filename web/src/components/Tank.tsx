import { Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { GoalTank } from './GoalTank';

/**
 * 6.1.0 (owner picked each one): the insides of a tank, words in the air and water below them. The page wraps it in its own
 * button or link with the class `tank`. BudgetTank is the Budget page's version, with its pace line and warnings.
 */
export function TankFace({ name, main, sub, level, drains = false }: { name: ReactNode; main: string; sub?: ReactNode; level: number; drains?: boolean }) {
  return (
    <>
      <span className="tank-text">
        <span className="row-name">{name}</span>
        <span key={main} className="tank-main">{main}</span>
        {sub && <span className="tank-sub">{sub}</span>}
      </span>
      <span className="tank-glass">
        <GoalTank progress={level} className={drains ? 'drains' : ''} />
      </span>
    </>
  );
}

/** The last, dashed cell of a grid of tanks. */
export function TankAdd({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" data-motion-key="add" className="tank tank-add" onClick={onClick}>
      <Plus size={22} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

/** The dashed "+ Add …" row under a list. */
export function AddRow({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="add-row" onClick={onClick}>
      <Plus size={18} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
