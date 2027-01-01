import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, cloneElement, isValidElement, type InputHTMLAttributes } from 'react';
import { Check, ChevronDown, Delete, Plus, Trash2, type LucideIcon, Wallet, CalendarDays, Tag, Clock, Coins, KeyRound, Lock, HandCoins, Mail, PencilLine, UserRound, Repeat, PiggyBank, Hash } from 'lucide-react';
import { haptic } from '../native';
import { curLabel, evalMoney, fmtMoney, groupThousands, hasMaths, plain, ungroupThousands } from '../domain/money';
import Illustration from './Illustration';
import { t } from '../i18n';
import { reducedMotion, useListMotion } from '../motion';
import { useUncovered } from './covered';
import { RollingNumber } from './RollingNumber';

/** Theme colours as CSS variables, so they follow light/dark mode (see styles.css). */
export const COLORS = {
  /** The main colour where it is text, a line or a tint (solid buttons use the CSS classes). */
  accent: 'var(--accent-text)',
  highlight: 'var(--highlight)',
  red: 'var(--red)',
  amber: 'var(--amber)',
  blue: 'var(--blue)',
  purple: 'var(--purple)',
  text: 'var(--text)',
  mute: 'var(--mute)',
};

/** Translucent version of any colour (works with CSS variables too). */
export const tint = (color: string, percent: number) => `color-mix(in srgb, ${color} ${percent}%, transparent)`;

/** Chart colours (readable on both light and dark cards). */
export const PALETTE = ['#8fb59c', '#9db4cf', '#c9a7c0', '#d2be9a', '#c49a7f', '#aab8bf', '#b7b68a', '#8c9c94']; // 2.8.1: the tonal set (was lime + bright pastels)

export function Card({ children, onClick, className = '', style }: { children: ReactNode; onClick?: () => void; className?: string; style?: CSSProperties }) {
  if (onClick) {
    return (
      <button type="button" className={`card clickable ${className}`} onClick={onClick} style={style}>
        {children}
      </button>
    );
  }
  return (
    <section className={`card ${className}`} style={style}>
      {children}
    </section>
  );
}

export function Bar({ value, color = COLORS.accent }: { value: number; color?: string }) {
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <div className="bar" role="progressbar" aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className="bar-fill" style={{ transform: `scaleX(${v})`, background: color }} />
    </div>
  );
}

export function Pill({ children, color }: { children: ReactNode; color: string }) {
  return (
    <span className="pill" style={{ color, background: tint(color, 15) }}>
      {children}
    </span>
  );
}

/**
 * A hero amount: big number, small currency ("3,100 EGP"). Reads and copies as one amount. Used by every
 * screen's top number (Home, Savings, a goal, Loans) so they all look the same (2.1.2).
 */
export function HeroAmount({ text, roll = false }: { text: string; roll?: boolean }) {
  const i = text.lastIndexOf(' ');
  if (i < 0) return <>{text}</>;
  return (
    <>
      {roll ? <RollingNumber text={text.slice(0, i)} /> : text.slice(0, i)}
      <span className="hero-cur">{' '}{text.slice(i + 1)}</span>
    </>
  );
}

/** 5.7.0: a page's hero money figure; its digits roll when it changes, once the sheet that changed it has closed. */
export function HeroMoney({ value, format }: { value: number; format: (minor: number) => string }) {
  return <HeroAmount roll text={format(useUncovered(value))} />;
}

/** 6.1.0: a page's big number, standing on the page itself, with a line above and under it. */
export function PageSum({ label, value, format, note }: { label?: string; value: number; format: (minor: number) => string; note?: ReactNode }) {
  return (
    <section className="page-sum" aria-label={label}>
      {label && <div className="page-sum-label">{label}</div>}
      <div className={`hero-value ${value < 0 ? 'is-over' : ''}`}>
        <HeroMoney value={value} format={format} />
      </div>
      {note && <p className="page-sum-note">{note}</p>}
    </section>
  );
}

/** Under a page about today, while another month is picked on Home. */
export function OtherMonth({ month, onBack }: { month: string; onBack: () => void }) {
  return (
    <p className="small mute other-month">
      {t('You picked {month}. This page needs the current month.', { month })}{' '}
      <button type="button" className="btn text small" onClick={onBack}>
        {t('Show this month')}
      </button>
    </p>
  );
}

/** 6.0.0: an amount in a line of the page, with digits that roll like the hero's. */
export function RollMoney({ value, format }: { value: number; format: (minor: number) => string }) {
  const [, digits, currency] = /^(.*?)(\s\S*)?$/.exec(format(useUncovered(value))) ?? [];
  return <><RollingNumber text={digits} />{currency}</>;
}

/**
 * 4.1.2: a list whose rows (`data-motion-key`) slide in, fold away and glide to their new places on an add,
 * delete or undo, like the Expenses list. A new `resetKey` (another month, another filter) just shows the new list.
 */
export function MotionList({ className, resetKey = '', children }: { className: string; resetKey?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useListMotion(ref, resetKey);
  return (
    <div ref={ref} className={`${className} list-motion`}>
      {children}
    </div>
  );
}

export function SectionTitle({ children, trailing }: { children: ReactNode; trailing?: ReactNode }) {
  return (
    <div className="section-title">
      <h2>{children}</h2>
      {trailing}
    </div>
  );
}

/** Empty list: a small line illustration and one line of text (2.0.0; `icon` is kept for old call sites). */
export function Empty({ text, art = 'receipt' }: { text: string; icon?: LucideIcon; art?: 'wallet' | 'receipt' | 'goal' }) {
  return (
    <div className="empty">
      <Illustration name={art} size={112} />
      <p>{text}</p>
    </div>
  );
}

export function KV({ k, v, color, bold }: { k: string; v: ReactNode; color?: string; bold?: boolean }) {
  return (
    <div className="kv">
      <span className="mute">{k}</span>
      <span style={{ color, fontWeight: bold ? 800 : 600 }}>{v}</span>
    </div>
  );
}

/** Icon inside a progress ring (reference design 2). */
export function RingIcon({ icon: Icon, color, progress, size = 48 }: { icon: LucideIcon; color: string; progress?: number; size?: number }) {
  const stroke = 4;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = progress === undefined ? 1 : Math.max(0, Math.min(1, progress));
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg className="ring-track" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" style={{ stroke: 'var(--card2)' }} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          style={{ stroke: color }}
          strokeOpacity={progress === undefined ? 0.4 : 1}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${c * p} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <Icon size={size * 0.42} className="ring-icon" />
    </div>
  );
}

export function IconBadge({ icon: Icon, color, size = 40, round = false }: { icon: LucideIcon; color: string; size?: number; round?: boolean }) {
  return (
    <span className="badge" style={{ width: size, height: size, background: color, borderRadius: round ? '50%' : size * 0.3 }}>
      <Icon size={size * 0.5} color="#fff" />
    </span>
  );
}

export function StatTile({
  label,
  value,
  color,
  icon,
  progress,
  progressLabel,
  sub,
}: {
  label: string;
  value: string;
  color: string;
  icon: LucideIcon;
  progress?: number;
  /** What the ring's % is of ("of your saving plan"); shown under the number. */
  progressLabel?: string;
  sub?: string;
}) {
  return (
    <div className="card stat-tile">
      <div className="row between start">
        <RingIcon icon={icon} color={color} progress={progress} />
        {progress !== undefined && (
          <span className="ring-pct">
            <strong style={{ color }}>{Math.round(progress * 100)}%</strong>
            {progressLabel && <span className="ring-pct-label">{progressLabel}</span>}
          </span>
        )}
      </div>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="tiny mute">{sub}</div>}
    </div>
  );
}

// ---------- form controls ----------

/** 6.1.4: the icons at the start of a row in a pop-up form (also sign-in and the offline page; styles.css hides them elsewhere). */
const FIELD_ICONS = {
  account: Wallet, calendar: CalendarDays, category: Tag, clock: Clock, currency: Coins, key: KeyRound, lock: Lock,
  loan: HandCoins, mail: Mail, note: PencilLine, person: UserRound, repeat: Repeat, saving: PiggyBank, tags: Hash,
} satisfies Record<string, LucideIcon>;
export type FieldIconName = keyof typeof FIELD_ICONS;

export function FieldIcon({ name }: { name: FieldIconName }) {
  const Icon = FIELD_ICONS[name];
  return <Icon size={22} className="field-icon" aria-hidden="true" />;
}

/**
 * A label with its control. In a pop-up it is a plain row (icon, label, value at the end) like Settings;
 * `big` is the form's one main amount: a large number under a small label.
 */
export function Field({ label, children, hint, icon, big = false }: { label: string; children: ReactNode; hint?: string; icon?: FieldIconName; big?: boolean }) {
  // A row has no box around it, so an empty text field has to say it can be typed in.
  const el = isValidElement<InputHTMLAttributes<HTMLInputElement>>(children) && children.type === 'input' ? children : null;
  const typed = el && !el.props.placeholder && !['date', 'time'].includes(el.props.type ?? 'text');
  return (
    <label className={`field ${big ? 'is-big' : 'is-row'}`}>
      <span className="field-label">
        {icon && <FieldIcon name={icon} />}
        <span>{label}</span>
      </span>
      {typed ? cloneElement(el, { placeholder: t('Type here') }) : children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

/**
 * Amount field. Every amount field understands maths ("45+30"); with `calc`, + − × ÷ keys appear
 * while it's focused (phone number pads have no + key), and the result shows underneath.
 */
export function MoneyInput({
  value,
  onChange,
  suffix,
  autoFocus,
  calc = false,
  label,
  placeholder = '0',
}: {
  value: string;
  onChange: (v: string) => void;
  suffix: string;
  autoFocus?: boolean;
  calc?: boolean;
  label?: string;
  /** Empty where leaving it empty means something else than 0 (AccountSetup). */
  placeholder?: string;
}) {
  const [focused, setFocused] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // 4.1.4: on touch phones the app's own number pad replaces the phone keyboard (inputMode none) for
  // amounts with maths. Mouse and keyboard users keep the small + − × ÷ row.
  const [coarse] = useState(() => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
  const pad = calc && coarse;
  const padOpen = pad && focused;
  const padRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = input.current;
    if (!padOpen || !el) return;
    el.form?.classList.add('numpad-open'); // hides the form's own save button and leaves room to scroll (styles.css)
    // 6.1.10: the pad used to open on top of the amount it types into. Measured without its slide-in, and again
    // when the phone's keyboard goes away and the screen grows.
    const clear = () => {
      const under = (el.closest('.field') ?? el).getBoundingClientRect().bottom + 12 - (window.innerHeight - (padRef.current?.offsetHeight ?? 0));
      if (under > 0) (el.closest('.sheet') ?? window).scrollBy({ top: under, behavior: reducedMotion() ? 'auto' : 'smooth' });
    };
    clear();
    window.addEventListener('resize', clear);
    return () => {
      window.removeEventListener('resize', clear);
      el.form?.classList.remove('numpad-open');
    };
  }, [padOpen]);
  // 2.3.0 (owner): thousands separators while typing ("1,000", "10,000", "100,000"). Only the display
  // has them; `value` stays plain. The caret keeps its place among the digits when commas come and go.
  const shown = groupThousands(value);
  const caret = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = input.current;
    if (caret.current === null || !el || document.activeElement !== el) return;
    let seen = 0;
    let pos = shown.length;
    for (let i = 0; i < shown.length; i++) {
      if (seen === caret.current) {
        pos = i;
        break;
      }
      if (shown[i] !== ',') seen += 1;
    }
    caret.current = null;
    el.setSelectionRange(pos, pos);
  }, [shown]);
  // Leaving the field (e.g. tapping Save) must not move the page under the finger: the keys and the
  // "= 75" line stay a moment longer, then go.
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const maths = hasMaths(value);
  const result = maths ? evalMoney(value) : null;
  const add = (op: string) => {
    const v = value.trim();
    onChange(v === '' || /[+−\-×÷]$/.test(v) ? v : `${v}${op}`);
    input.current?.focus();
  };
  const press = (k: string) => {
    haptic('LIGHT');
    const v = value.trim();
    if (k === 'back') return onChange(v.slice(0, -1));
    if (v.length >= 24) return;
    if (OPS.includes(k)) {
      if (v === '') return;
      return onChange(/[+−\-×÷]$/.test(v) ? v.slice(0, -1) + k : v + k);
    }
    if (k === '.') {
      const last = v.split(/[+−\-×÷]/).pop() ?? '';
      if (last.includes('.')) return;
      return onChange(v + (last === '' ? '0.' : '.'));
    }
    onChange(v + k);
  };
  const submitBtn = padOpen ? [...(input.current?.form?.querySelectorAll<HTMLButtonElement>('button[type=submit]') ?? [])].pop() : undefined;
  const goLabel = submitBtn?.textContent?.trim();
  const total = value.trim() ? evalMoney(value) : null;
  const go = () => {
    const form = input.current?.form;
    if (!form || !submitBtn || submitBtn.disabled) return;
    haptic('MEDIUM');
    form.requestSubmit(submitBtn);
    input.current?.blur();
  };
  const keep = (e: { preventDefault: () => void }) => e.preventDefault(); // the field keeps focus (and the pad stays)
  return (
    <>
      <div className="input-wrap">
        <input
          ref={input}
          className="input"
          inputMode={pad ? 'none' : 'decimal'}
          autoComplete="off"
          value={shown}
          autoFocus={autoFocus}
          aria-label={label}
          onChange={(e) => {
            const typed = e.target.value;
            const raw = ungroupThousands(typed, shown !== value);
            // Characters (not counting thousands commas) before the caret, to put it back after re-grouping.
            // Only when the commas change (otherwise the browser already has it right, e.g. "12,5").
            const before = typed.slice(0, e.target.selectionStart ?? typed.length);
            caret.current = groupThousands(raw) === typed ? null : before.replace(/,/g, '').length;
            onChange(raw);
          }}
          onFocus={() => {
            if (leaveTimer.current) clearTimeout(leaveTimer.current);
            setFocused(true);
          }}
          onBlur={() => {
            leaveTimer.current = setTimeout(() => {
              setFocused(false);
              if (maths && result !== null) onChange(plain(result)); // "45+30" becomes "75"
            }, 250);
          }}
          placeholder={placeholder}
        />
        <span className="input-suffix">{curLabel(suffix)}</span>
      </div>
      {maths && (
        <div className="calc-result" aria-live="polite">
          {result === null ? t('Check the sum') : `= ${fmtMoney(result, suffix)}`}
        </div>
      )}
      {padOpen && (
        <div ref={padRef} className="numpad" role="group" aria-label={t('Number pad')}>
          <div className="numpad-head">
            {/* What is being typed, where the eyes are; the field itself says it to screen readers */}
            <span className={`numpad-total ${value.trim() ? '' : 'is-empty'}`} aria-hidden="true">
              {maths && result !== null ? fmtMoney(result, suffix) : <><bdi dir="ltr">{shown || '0'}</bdi> <small>{curLabel(suffix)}</small></>}
            </span>
            <span className="numpad-sum" dir="ltr" aria-hidden="true">{maths && result !== null ? value : ''}</span>
            <button type="button" tabIndex={-1} className="numpad-hide" aria-label={t('Hide number pad')} onMouseDown={keep} onClick={() => input.current?.blur()}>
              <ChevronDown size={22} />
            </button>
          </div>
          <div className="numpad-keys" dir="ltr">
            {PAD_KEYS.map(([k, name]) => (
              <button
                key={k}
                type="button"
                tabIndex={-1}
                className={OPS.includes(k) ? 'op' : k === 'back' ? 'back' : undefined}
                aria-label={name ? t(name) : undefined}
                onMouseDown={keep}
                onClick={() => press(k)}
              >
                {k === 'back' ? <Delete size={22} /> : k}
              </button>
            ))}
          </div>
          {goLabel && (
            <button type="button" tabIndex={-1} className="btn primary block numpad-go" aria-label={goLabel} disabled={submitBtn?.disabled} onMouseDown={keep} onClick={go}>
              {goLabel}
              {total !== null && total > 0 && <span className="numpad-go-amt">· {fmtMoney(total, suffix)}</span>}
            </button>
          )}
        </div>
      )}
      {calc && !pad && focused && (
        <div className="calc-keys" role="group" aria-label={t('Maths')}>
          {[
            ['+', t('Plus')],
            ['−', t('Minus')],
            ['×', t('Times')],
            ['÷', t('Divided by')],
          ].map(([op, name]) => (
            // mousedown would take focus from the field (and hide these keys) before the click. Not a Tab stop either:
            // they go when the field is left, and took the focus with them (a keyboard has its own + and -).
            <button key={op} type="button" tabIndex={-1} aria-label={name} onMouseDown={(e) => e.preventDefault()} onClick={() => add(op)}>
              {op}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

const OPS = ['+', '−', '×', '÷'];
/** The pad's keys, row by row; the second item names a key that isn't its own label. */
const PAD_KEYS: [string, string?][] = [
  ['7'], ['8'], ['9'], ['÷', 'Divided by'],
  ['4'], ['5'], ['6'], ['×', 'Times'],
  ['1'], ['2'], ['3'], ['−', 'Minus'],
  ['.', 'Decimal point'], ['0'], ['back', 'Delete last digit'], ['+', 'Plus'],
];

export function Segmented<T extends string | boolean>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  // 4.1.2: one highlight slides under the chosen option (styles.css .segmented::before) instead of jumping
  const i = options.findIndex((o) => o.value === value);
  return (
    <div className="segmented" role="tablist" style={{ '--seg-i': Math.max(0, i), '--seg-n': options.length, '--seg-o': i < 0 ? 0 : 1 } as CSSProperties}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="tab"
          aria-selected={o.value === value}
          className={o.value === value ? 'active' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * 2.4.0 (critique P1): errors are announced (role="alert") and, in a sheet, stick just above the pinned
 * Save button, so a refused save never looks like a dead button with the reason scrolled out of view.
 */
export function FormError({ text }: { text: string | null }) {
  return text ? (
    <p className="form-error" role="alert">
      {text}
    </p>
  ) : null;
}

/** `done` (5.7.0): it's saved; the word with a check that draws itself, shown for a moment before the sheet closes. */
export function SaveButton({ label, busy, done }: { label: string; busy: boolean; done?: string }) {
  return (
    <button type="submit" className={`btn primary block ${done ? 'is-done' : ''}`} disabled={busy}>
      {done ? (
        <span className="save-done" role="status">
          <Check size={22} strokeWidth={3} aria-hidden="true" /> {done}
        </span>
      ) : busy ? (
        t('Saving…')
      ) : (
        label
      )}
    </button>
  );
}

export function PageHeader({ title, left, right }: { title: ReactNode; left?: ReactNode; right?: ReactNode }) {
  return (
    <header className="page-header">
      <div className="ph-side">{left}</div>
      <h1>{title}</h1>
      <div className="ph-side right">{right}</div>
    </header>
  );
}

export function IconButton({ icon: Icon, label, onClick, color, flip }: { icon: LucideIcon; label: string; onClick: () => void; color?: string; flip?: boolean }) {
  return (
    <button type="button" className="icon-btn" aria-label={label} title={label} onClick={onClick} style={{ color }}>
      <Icon size={22} className={flip ? 'flip-rtl' : undefined} />
    </button>
  );
}

/** Small coloured "+ Add" button used in section headers on every tab. */
export function AddButton({ label = t('Add'), onClick, title }: { label?: string; onClick: () => void; title?: string }) {
  return (
    <button type="button" className="add-btn" onClick={onClick} title={title} aria-label={title}>
      <Plus size={16} />
      <span>{label}</span>
    </button>
  );
}

/** Coloured bin button for removing a row. */
export function DeleteButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="del-btn" aria-label={label} title={label} onClick={onClick}>
      <Trash2 size={18} />
    </button>
  );
}

/** Floating round button above the bottom bar (e.g. quick add). `title` is the spoken / tooltip name. */
export function Fab({ label, title, onClick, icon: Icon }: { label: string; title: string; onClick: () => void; icon: LucideIcon }) {
  // Shrinks to a round icon once the page is scrolled, so it covers less of the content under it.
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const onScroll = () => setCompact(window.scrollY > 120);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return (
    <button type="button" className={`fab ${compact ? 'is-compact' : ''}`} onClick={onClick} aria-label={title} title={title}>
      <Icon size={22} />
      <span>{label}</span>
    </button>
  );
}
