import { useSyncExternalStore } from 'react';
import { t } from './i18n';
import { BudgetNative, isNative } from './native';
import { readLock } from './pin';
import { getThemePref, THEME_EVENT, type ThemePref } from './theme';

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

/**
 * 5.6.0: the widgets wear the app's theme. Ten colour tokens, in the order WidgetPalette.java reads them:
 * card, title, numbers, labels, accent text, + button, its "+", ring track, heading over, over budget.
 */
const WIDGET_TOKENS = ['--card', '--mute', '--text', '--text2', '--accent-text', '--accent', '--on-accent', '--line', '--amber', '--red'] as const;

/** "#abc" / "#AABBCC" → "#aabbcc"; anything else (a gradient, rgba…) → null, and the widget keeps its own colours. */
export function hex6(v: string): string | null {
  const s = v.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return null;
}

/** One mode's palette as "#rrggbb,…" from the given token reader, or '' when a token isn't a plain colour. */
export function paletteString(read: (token: string) => string): string {
  const out: string[] = [];
  for (const k of WIDGET_TOKENS) {
    const h = hex6(read(k));
    if (!h) return '';
    out.push(h);
  }
  return out.join(',');
}

export interface WidgetColors {
  /** dark / light, or system: the phone's dark mode decides each time a widget is drawn. */
  wMode: ThemePref;
  wDark: string;
  wLight: string;
}

/**
 * The current theme's light and dark palettes, read from the page's own CSS tokens. Both are read by switching
 * data-theme for a moment and back in the same task, so nothing is painted in between.
 */
export function widgetColors(): WidgetColors {
  const root = document.documentElement;
  const was = root.getAttribute('data-theme');
  const read = (mode: 'dark' | 'light') => {
    root.setAttribute('data-theme', mode);
    const cs = getComputedStyle(root);
    return paletteString((k) => cs.getPropertyValue(k));
  };
  try {
    return { wMode: getThemePref(), wDark: read('dark'), wLight: read('light') };
  } finally {
    if (was === null) root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', was);
  }
}

let lastSent = '';
let lastText: WidgetText | null = null;
/** Sends new widget text (and the theme's colours) to the app, only when something changed. Does nothing in the browser. */
export function sendWidget(w: WidgetText) {
  if (!isNative()) return;
  lastText = w;
  const full = { ...w, ...widgetColors() };
  const key = JSON.stringify(full);
  if (key === lastSent) return;
  lastSent = key;
  void BudgetNative.updateWidget(full).catch(() => undefined); // an older app without the widget
}

// 5.6.0: a new theme, or light/dark, repaints the widgets at once (theme.ts sends this event).
if (typeof window !== 'undefined') {
  window.addEventListener(THEME_EVENT, () => {
    if (lastText) sendWidget(lastText);
  });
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
