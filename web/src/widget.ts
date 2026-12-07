import { useSyncExternalStore } from 'react';
import { t } from './i18n';
import { BudgetNative, isNative } from './native';
import { readLock } from './pin';

/** Colour of a widget number: on track, heading over (forecast), over budget, or no amounts shown. */
export type WidgetTone = 'ok' | 'warn' | 'over' | 'none';

/**
 * Everything the Android home-screen widgets show, already translated and formatted (the app sends it;
 * the widgets only draw it). 2.x: the 3×1 widget (title/value/sub/add). 3.1.0: the 1×1 "Left today"
 * (short/shortLabel), the 1×1 Quick add (add) and the 2×2 "This month" (m*).
 */
export interface WidgetText {
  title: string;
  value: string;
  sub: string;
  /** Label of the + button (it opens Quick add). */
  add: string;
  /** 1×1: today's amount in whole units, or '' when amounts are hidden. */
  short: string;
  shortLabel: string;
  tone: WidgetTone;
  /** 2×2 "This month". */
  mTitle: string;
  mDays: string;
  /** Share of the month's money used, 0–100; -1 hides the ring (amounts hidden, or no income set). */
  mPct: number;
  mPctText: string;
  mUsed: string;
  mStatus: string;
}

export interface WidgetInput {
  perDay: number;
  /** Going-out days left, today included (every day unless the user picked going-out days). */
  days: number;
  /** 5.0.2: every calendar day left; defaults to `days`. */
  calendarDays?: number;
  /** 5.0.2: today is not a going-out day; `perDay` is then the amount for the going-out days to come. */
  dayOff?: boolean;
  left: number;
  /** The month's income (fixed + extra); 0 when no budget is set. */
  income: number;
  /** The forecast's money left at month end, or null when the forecast line is hidden. */
  projectedLeft: number | null;
  fmt: (minor: number) => string;
}

const daysText = (days: number) => (days === 1 ? t('Last day') : t('{n} days left', { n: days }));

/**
 * What the Android home-screen widgets show (pure, unit-tested). With App lock on, with
 * "Show amounts on widgets" off, or signed out, it never shows amounts: anyone can see a home screen.
 */
export function widgetText(x: WidgetInput | null, locked: boolean): WidgetText {
  const add = t('Add expense');
  const hidden = (sub: string, days: string): WidgetText => ({
    title: t('Masrofy'),
    value: '',
    sub,
    add,
    short: '',
    shortLabel: sub === t('Open Masrofy to sign in.') ? t('Sign in') : t('Open app'),
    tone: 'none',
    mTitle: t('This month'),
    mDays: days,
    mPct: -1,
    mPctText: '',
    mUsed: '',
    mStatus: sub,
  });
  if (!x) return hidden(t('Open Masrofy to sign in.'), '');
  const calendarDays = x.calendarDays ?? x.days;
  if (locked) return hidden(t('Open Masrofy to see your month.'), daysText(calendarDays));

  const over = x.left < 0;
  const tone: WidgetTone = over ? 'over' : x.projectedLeft !== null && x.projectedLeft < 0 ? 'warn' : 'ok';
  // Whole units on the 1×1: no room for piastres.
  const whole = (m: number) => x.fmt(Math.trunc(m / 100) * 100);
  const used = x.income - x.left;
  // The ring stops at full; the text can say 120%.
  const raw = x.income > 0 ? Math.max(0, Math.round((used / x.income) * 100)) : -1;
  const month = {
    mTitle: t('This month'),
    mDays: daysText(calendarDays),
    mPct: Math.min(100, raw),
    mPctText: raw >= 0 ? `${raw}%` : '',
    mUsed: x.income > 0 ? t('{used} of {total}', { used: x.fmt(used), total: x.fmt(x.income) }) : t('Set your income on the Budget tab.'),
    mStatus: over ? t('Over budget') : tone === 'warn' ? t('Heading over') : t('On track'),
  };
  if (x.perDay < 0 || over) {
    return { title: t('Over budget'), value: x.fmt(-x.left), sub: t('over this month'), add, short: whole(-x.left), shortLabel: t('over'), tone: 'over', ...month };
  }
  if (x.dayOff) {
    return {
      title: t('Day off'),
      value: x.fmt(x.perDay),
      sub: t('a day on other days · {amount} left', { amount: x.fmt(x.left) }),
      add,
      short: whole(x.perDay),
      shortLabel: t('day off'),
      tone,
      ...month,
    };
  }
  const goingOut = x.days !== calendarDays;
  return {
    title: t('Left today'),
    value: x.fmt(x.perDay),
    sub:
      calendarDays === 1
        ? t('{amount} left · last day', { amount: x.fmt(x.left) })
        : goingOut
          ? t('{amount} left · {n} days, not counting days off', { amount: x.fmt(x.left), n: x.days })
          : t('{amount} left · {n} days to go', { amount: x.fmt(x.left), n: x.days }),
    add,
    short: whole(x.perDay),
    shortLabel: t('left today'),
    tone,
    ...month,
  };
}

let lastSent = '';
/** Sends new widget text to the app (only when it changed). Does nothing in the browser. */
export function sendWidget(w: WidgetText) {
  if (!isNative()) return;
  const key = JSON.stringify(w);
  if (key === lastSent) return;
  lastSent = key;
  void BudgetNative.updateWidget(w).catch(() => undefined); // an older app without the widget
}

// ---------- Settings → "Show amounts on widgets" (this phone only; on by default) ----------

const PREF = (uid: number) => `bm-widget-amounts:${uid}`;
const EVENT = 'bm-widget-pref';

export function widgetAmountsOn(uid: number): boolean {
  try {
    return localStorage.getItem(PREF(uid)) !== 'off';
  } catch {
    return true;
  }
}

export function setWidgetAmounts(uid: number, on: boolean) {
  try {
    if (on) localStorage.removeItem(PREF(uid));
    else localStorage.setItem(PREF(uid), 'off');
  } catch {
    /* private mode: stays on for this visit */
  }
  widgetPrefChanged();
}

/** Tell the widgets to redraw (the switch above, or App lock turned on / off). */
export function widgetPrefChanged() {
  window.dispatchEvent(new Event(EVENT));
}

const subscribe = (fn: () => void) => {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
};

/**
 * Whether the widgets may show amounts: the switch is on and App lock is off. Re-read when either
 * changes, so the widgets redraw at once.
 */
export function useWidgetAmounts(uid: number): boolean {
  return useSyncExternalStore(subscribe, () => widgetAmountsOn(uid) && !readLock(uid), () => true);
}
