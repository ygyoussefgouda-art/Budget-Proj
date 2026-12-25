import { ChevronRight, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

/**
 * 6.1.3 (owner picked "everyday things first"): Settings has no cards any more, only plain rows with a thin line between
 * them. A row does one thing: it opens something (SetRow) or it is a switch (SetSwitch).
 */
export function SetGroup({ title, trailing, className = '', children }: { title?: string; trailing?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`set-group ${className}`}>
      {title && (
        <div className="set-title">
          <h2>{title}</h2>
          {trailing}
        </div>
      )}
      {children}
    </section>
  );
}

function RowText({ label, sub, subLtr }: { label: string; sub?: ReactNode; subLtr?: boolean }) {
  return (
    <span className="set-text">
      <span className="set-label">{label}</span>
      {sub && (
        <span className="set-sub">
          {subLtr ? <bdi dir="ltr">{sub}</bdi> : sub}
        </span>
      )}
    </span>
  );
}

type RowProps = {
  icon: LucideIcon;
  label: string;
  sub?: ReactNode;
  /** the second line is Latin text (an email), whatever the language */
  subLtr?: boolean;
  /** a word at the end ("Change") instead of the arrow */
  value?: string;
  /** can't be undone: written in red */
  danger?: boolean;
  /** the icon points somewhere, so it turns around in Arabic */
  flip?: boolean;
  /** one of these: a page, a link out, or an action */
  to?: string;
  href?: string;
  onClick?: () => void;
  /** opens a page or a form (arrow at the end); false = acts at once */
  opens?: boolean;
};

export function SetRow({ icon: Icon, label, sub, subLtr, value, danger, flip, to, href, onClick, opens = true }: RowProps) {
  const inside = (
    <>
      <Icon size={20} strokeWidth={1.9} className={`set-icon ${flip ? 'flip-rtl' : ''}`} aria-hidden="true" />
      <RowText label={label} sub={sub} subLtr={subLtr} />
      {value ? <span className="set-value">{value}</span> : opens && <ChevronRight size={18} className="set-arrow flip-rtl" aria-hidden="true" />}
    </>
  );
  const cls = `set-row ${danger ? 'is-danger' : ''}`;
  if (to) return <Link to={to} className={cls}>{inside}</Link>;
  if (href) return <a href={href} className={cls}>{inside}</a>;
  return <button type="button" className={cls} onClick={onClick}>{inside}</button>;
}

/** A switch row. The switch shows `checked` only: when turning it on needs a form first, it moves once that is done. */
export function SetSwitch({ icon: Icon, label, sub, checked, onChange, disabled, id }: { icon?: LucideIcon; label: string; sub?: ReactNode; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; id?: string }) {
  return (
    <label className="set-row">
      {Icon && <Icon size={20} strokeWidth={1.9} className="set-icon" aria-hidden="true" />}
      <RowText label={label} sub={sub} />
      <input id={id} type="checkbox" role="switch" className="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/** A row with its own control at the end (a list to pick from, a time). */
export function SetField({ icon: Icon, label, sub, children }: { icon?: LucideIcon; label: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <label className="set-row set-field">
      {Icon && <Icon size={20} strokeWidth={1.9} className="set-icon" aria-hidden="true" />}
      <RowText label={label} sub={sub} />
      {children}
    </label>
  );
}
