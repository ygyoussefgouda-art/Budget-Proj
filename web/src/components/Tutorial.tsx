import { Lock, Plus, ShieldCheck } from 'lucide-react';
import { BiometricToggle } from './AppLockSettings';
import Brand, { BrandMark } from './Brand';
import { makeLock, PIN_RE, readLock, saveLock } from '../pin';
import MonthStartPicker from './MonthStartPicker';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { saveBudget } from './BudgetForms';
import { Field, HeroAmount, MoneyInput } from './ui';
import { useCountTo } from './useCountTo';
import { dailyAllowance } from '../domain/calc';
import { parseMoneyOrZero, plainOrEmpty, wholeUnits } from '../domain/money';
import { isRtl, t } from '../i18n';
import { isNative } from '../native';
import { monthLabel, shortDate, todayIso, useApp } from '../state';
import { APP_NAME } from '../version';

const KEY = 'bm-tutorial-done'; // + ':<user id>'
const EVENT = 'bm-show-tutorial';

type Kind = 'payday' | 'income' | 'lock' | 'first';

interface Step {
  kind: Kind;
  title: string;
  text: string;
}

/**
 * 5.0.1 rework (owner: "rework the tutorial"): a full-screen setup instead of a card over Home. Four steps,
 * each one a thing you do, with a live preview of your daily amount on top so you see the payoff while you
 * answer. "Where things are" went (the bottom bar explains itself); welcome is the logo on the first screen.
 * The PIN step stays (owner's request in 2.1.3) and can be left empty.
 */
const STEPS: Step[] = [
  {
    kind: 'payday',
    title: 'When do you get your money?',
    text: 'Tap the day your salary or allowance usually arrives. Your budget month starts on that day.',
  },
  {
    kind: 'income',
    title: 'How much do you get a month?',
    text: 'Your allowance or salary. Masrofy uses it to work out what is left and your daily amount.',
  },
  {
    kind: 'lock',
    title: 'Lock the app with a PIN',
    text: 'Keep your budget private on this phone: the app asks for the PIN when it is opened again. It stays on this phone and is separate from your password.',
  },
  {
    kind: 'first',
    title: 'Log what you spend',
    text: 'Tap + at the bottom each time you pay for something. Your daily amount goes down as you spend.',
  },
];

/** Shows the tutorial again (used by Settings). */
export function restartTutorial() {
  window.dispatchEvent(new Event(EVENT));
}

/** Remembered per account on this device, so every new account sees it once. */
const keyFor = (userId: number) => `${KEY}:${userId}`;

/** 2.7.0: also read by the month wrap-up, which never opens over the first-run tour. */
export function alreadyDone(userId: number) {
  try {
    return localStorage.getItem(keyFor(userId)) === '1';
  } catch {
    return false;
  }
}

/**
 * What Home will show as the daily amount, worked out from the income being typed (before it is saved):
 * today's money left, moved by the difference between the typed and the saved income.
 */
function DailyPreview({ typedIncome }: { typedIncome: number | null }) {
  const { summary: s, fmt, month, startDay } = useApp();
  const income = typedIncome ?? s?.income ?? 0;
  const left = (s?.moneyLeft ?? 0) + (income - (s?.income ?? 0));
  const a = dailyAllowance(left, todayIso(), month, startDay);
  const perDay = a ? a.perDay : 0;
  const shown = useCountTo(perDay, 'setup') ?? perDay;
  const empty = income <= 0;
  return (
    <div className={`setup-preview${empty ? ' is-empty' : ''}`} aria-live="polite">
      <span className="setup-preview-label">{t('Your daily amount')}</span>
      <strong className="setup-preview-sum num">{empty ? '—' : <HeroAmount text={fmt(wholeUnits(shown))} />}</strong>
      <span className="setup-preview-sub">
        {empty
          ? t('Add your income to see it.')
          : a && t('{amount} left, until {date}', { amount: fmt(wholeUnits(left)), date: shortDate(a.until) })}
      </span>
    </div>
  );
}

/** First-run setup: full screen, four short steps over Home. */
export default function Tutorial() {
  const { user, data, month, refresh } = useApp();
  const [open, setOpen] = useState(() => !alreadyDone(user.id));
  const [i, setI] = useState(0);
  const [income, setIncome] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [locked, setLocked] = useState(() => !!readLock(user.id));
  const nav = useNavigate();
  const loc = useLocation();
  const card = useRef<HTMLDivElement>(null);
  const s = STEPS[i];
  const last = i === STEPS.length - 1;

  useEffect(() => {
    // Replaying the tour starts clean: no PIN or error left from last time.
    const show = () => {
      setI(0);
      setErr(null);
      setPin('');
      setPin2('');
      setOpen(true);
    };
    window.addEventListener(EVENT, show);
    return () => window.removeEventListener(EVENT, show);
  }, []);

  // The lock may have been turned on or off in Settings since: read it each time the lock step shows.
  useEffect(() => {
    if (open && s.kind === 'lock') setLocked(!!readLock(user.id));
  }, [open, s.kind, user.id]);

  // Every step happens over Home (the last one shows its bottom bar).
  useEffect(() => {
    if (open && loc.pathname !== '/') nav('/');
  }, [open, loc.pathname, nav]);

  // The income step starts from what is already saved for this month.
  useEffect(() => {
    if (open && s.kind === 'income') setIncome(plainOrEmpty(data?.budget.income ?? 0));
  }, [open, s.kind, data?.budget.income]);

  // While open: the app behind can't be reached by Tab or a screen reader; the bottom bar is shown on the
  // last step, which points at its + button.
  useEffect(() => {
    if (!open) return;
    const root = document.getElementById('root');
    root?.setAttribute('inert', '');
    document.body.classList.toggle('tutorial-nav', s.kind === 'first');
    document.body.classList.add('no-scroll');
    return () => {
      root?.removeAttribute('inert');
      document.body.classList.remove('tutorial-nav', 'no-scroll');
    };
  }, [open, s.kind]);

  // On close, put focus back where it was (or on the first control of the page) instead of leaving it on
  // <body>. Runs after the effect above has removed `inert`, and never takes focus from a sheet that opened.
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    return () => {
      setTimeout(() => {
        const now = document.activeElement;
        if (now && now !== document.body) return;
        const target =
          prev && prev !== document.body && prev.isConnected
            ? prev
            : document.querySelector<HTMLElement>('main button, main a[href]');
        target?.focus({ preventScroll: true });
      }, 0);
    };
  }, [open]);

  // Each new step: focus the screen (its live region reads "Step n of 4" and the title).
  useEffect(() => {
    if (open) card.current?.focus({ preventScroll: true });
  }, [open, i]);

  const done = useCallback(() => {
    try {
      localStorage.setItem(keyFor(user.id), '1');
    } catch {
      /* ignore */
    }
    setOpen(false);
  }, [user.id]);

  const finish = useCallback(() => {
    done();
    nav('/');
  }, [done, nav]);

  /** Turns the app lock on from the tour (locks 5 minutes after leaving, as in Settings). False = not valid. */
  const setLock = async () => {
    if (!PIN_RE.test(pin)) return setErr(t('Use 4 to 6 digits.')), false;
    if (pin !== pin2) return setErr(t('The two PINs do not match.')), false;
    setBusy(true);
    saveLock(user.id, await makeLock(pin, 5));
    setBusy(false);
    setPin('');
    setPin2('');
    setLocked(true);
    return true;
  };

  const go = async (to: number) => {
    setErr(null);
    // Leaving the lock step forwards with a PIN typed in turns the lock on (nothing typed = skip it).
    if (s.kind === 'lock' && to > i && !locked && (pin || pin2) && !(await setLock())) return;
    // Leaving the income step forwards saves the amount (empty = leave it as it is).
    if (s.kind === 'income' && to > i && income.trim()) {
      const v = parseMoneyOrZero(income);
      if (v === null) return setErr(t('Use numbers only (leave a field empty for 0).'));
      if (data && v !== data.budget.income) {
        setBusy(true);
        try {
          await saveBudget(month, data.budget, { income: v });
          await refresh();
        } catch (x) {
          setBusy(false);
          return setErr((x as Error).message);
        }
        setBusy(false);
      }
    }
    setI(to);
  };

  // The arrow keys move like Back / Next, so leaving the income or lock step still saves what was typed.
  const stepBy = useRef<(d: number) => void>(() => {});
  stepBy.current = (d) => {
    const to = i + d;
    if (busy || to < 0 || to > STEPS.length - 1) return;
    void go(to);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      // Keys inside the day picker or a field belong to them.
      if (el?.closest('.day-grid') || el?.tagName === 'INPUT' || el?.tagName === 'SELECT') return;
      // 2.4.2: the Android permissions screen is shown first, on top: its keys are its own.
      if (document.querySelector('.perm-page')) return;
      // Esc closes the tour for now; it opens again next time until it is finished or skipped.
      if (e.key === 'Escape') setOpen(false);
      const fwd = isRtl() ? 'ArrowLeft' : 'ArrowRight';
      const back = isRtl() ? 'ArrowRight' : 'ArrowLeft';
      if (e.key === fwd && !last) stepBy.current(1);
      if (e.key === back) stepBy.current(-1);
      // Keep Tab inside the screen.
      if (e.key === 'Tab' && card.current) {
        const f = [...card.current.querySelectorAll<HTMLElement>('button:not(:disabled), input, [tabindex="0"]')];
        if (!f.length) return;
        const first = f[0];
        const lastEl = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === card.current)) {
          e.preventDefault();
          lastEl.focus();
        } else if (!e.shiftKey && document.activeElement === lastEl) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, last]);

  if (!open) return null;
  const stepLabel = t('Step {n} of {total}', { n: i + 1, total: STEPS.length });
  const starters = (data?.categories.length ?? 0) > 0;
  // The preview follows the income field while it is typed; elsewhere it shows what is saved.
  const typed = s.kind === 'income' && income.trim() ? parseMoneyOrZero(income) : null;

  return createPortal(
    <div className="tutorial-backdrop">
      <div className="tutorial" role="dialog" aria-modal="true" aria-label={t('Welcome to {app}', { app: t(APP_NAME) })} aria-describedby="tut-title" tabIndex={-1} ref={card}>
        <div className="tutorial-head">
          <span className="tutorial-brand" aria-hidden="true">
            <BrandMark size={24} />
            <Brand />
          </span>
          <button type="button" className="btn text small tutorial-skip" onClick={finish}>
            {t('Skip')}
          </button>
        </div>
        <div className="tutorial-progress" role="progressbar" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={i + 1} aria-label={stepLabel}>
          {STEPS.map((_, n) => (
            <span key={n} className={n <= i ? 'on' : ''} />
          ))}
        </div>

        <div className="tutorial-body">
          {s.kind !== 'lock' && <DailyPreview typedIncome={typed} />}

          <p className="tiny mute tutorial-step" aria-live="polite">
            {stepLabel}
          </p>
          <h2 id="tut-title" className="tutorial-title">
            {t(s.title)}
          </h2>
          <p className="tutorial-text">{t(s.text)}</p>

          {s.kind === 'payday' && (
            <div className="tutorial-field">
              <MonthStartPicker />
              <p className="tiny mute">{t('You can change this later in Settings → Month start.')}</p>
            </div>
          )}

          {s.kind === 'income' && (
            <div className="tutorial-field">
              <Field label={t('Income for {month}', { month: monthLabel(month) })}>
                <MoneyInput value={income} onChange={setIncome} suffix={user.currency} />
              </Field>
              <p className="tiny mute">{t('Not sure yet? Leave it empty and set it later from Home.')}</p>
            </div>
          )}

          {s.kind === 'lock' &&
            (locked ? (
              <div className="tutorial-field stack">
                <p className="tutorial-done">
                  <ShieldCheck size={18} aria-hidden="true" /> {t('App lock is on.')}
                </p>
                {/* Android app only (hidden in a browser or on a phone without fingerprint / face). */}
                <BiometricToggle />
                <p className="tiny mute">{t('Change the PIN or when it locks in Settings → App lock.')}</p>
              </div>
            ) : (
              <div className="tutorial-field">
                <div className="grid2">
                  <Field label={t('PIN (4–6 digits)')}>
                    <input className="input pin-input" type="password" inputMode="numeric" autoComplete="off" maxLength={6} dir="ltr" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
                  </Field>
                  <Field label={t('Repeat the PIN')}>
                    <input className="input pin-input" type="password" inputMode="numeric" autoComplete="off" maxLength={6} dir="ltr" value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))} />
                  </Field>
                </div>
                <button type="button" className="btn tonal block" style={{ marginTop: 12 }} disabled={busy} onClick={() => void (async () => { setErr(null); await setLock(); })()}>
                  <Lock size={18} aria-hidden="true" /> {t('Turn on app lock')}
                </button>
                <p className="tiny mute">
                  {isNative()
                    ? t('Next you can unlock with your fingerprint instead of typing it. Not now? Leave it empty.')
                    : t('Not now? Leave it empty. You can turn it on later in Settings → App lock.')}
                </p>
              </div>
            ))}

          {s.kind === 'first' && (
            <div className="tutorial-field">
              <p className="tutorial-plus">
                <span className="tutorial-plus-key" aria-hidden="true">
                  <Plus size={18} />
                </span>
                {t('Pick a category, type the amount, done. You can attach a receipt, split it with a friend or add #tags later.')}
              </p>
              {starters && <p className="tiny mute">{t('We added a few everyday categories, like Food and Transport. Rename or remove them any time on Budget.')}</p>}
            </div>
          )}
          {err && <p className="form-error">{err}</p>}
        </div>

        <div className="tutorial-actions">
          {last ? (
            <>
              <button type="button" className="btn ghost" onClick={finish}>
                {t('Not now')}
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  done();
                  nav('/?add=expense');
                }}
              >
                {t('Log an expense')}
              </button>
            </>
          ) : (
            <>
              {i > 0 ? (
                <button type="button" className="btn ghost" onClick={() => void go(i - 1)}>
                  {t('Back')}
                </button>
              ) : (
                <span />
              )}
              <button type="button" className="btn primary" disabled={busy} onClick={() => void go(i + 1)}>
                {t('Next')}
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
