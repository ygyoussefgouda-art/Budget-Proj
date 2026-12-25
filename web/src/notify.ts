import { useEffect, useState } from 'react';
import { monthOf, periodRange, type BudgetAlert, type DueItem, type Goal, type PlannedItem } from './domain/calc';
import { locale, t } from './i18n';
import { isNative, LocalNotifications, type LocalNotification } from './native';

/**
 * Reminders in the Android app: local notifications scheduled on the phone (no Firebase, no push
 * server). Worked out from data the app already has, each one only once.
 */
export interface ReminderPrefs {
  budget: boolean; // a category reaches 80% / 100% of its budget
  recurring: boolean; // a recurring expense is due
  daily: boolean; // "Log today's expenses" every evening
  dailyTime: string; // "HH:MM"
  monthEnd: boolean; // a summary on the last evening of the budget month
  fortnight: boolean; // every 2 weeks: how much money is left
  forecast: boolean; // 3.0.0: at most once a week, when the forecast turns short
  planned: boolean; // 3.11.0: on a planned expense's day, ask how it went
  payday: boolean; // 6.1.2: on payday, the goals that ask for their saving
}
const DEFAULTS: ReminderPrefs = { budget: true, recurring: true, daily: false, dailyTime: '20:00', monthEnd: true, fortnight: true, forecast: true, planned: true, payday: true };
const prefsKey = (uid: number) => `bm-reminders:${uid}`;
const sentKey = (uid: number) => `bm-notified:${uid}`;
const forecastKey = (uid: number) => `bm-forecast-note:${uid}`;
const DAILY_ID = 1_000_000;
const MONTH_END_ID = 1_000_001;
const FORTNIGHT_ID = 1_000_002;
const FORECAST_ID = 1_000_003;
const PAYDAY_ID = 1_000_004;

/** This budget month's numbers for the money notifications (minor units; `fmt` formats them). */
export interface MonthEndInput {
  month: string;
  /** First and last day of the budget month, 'YYYY-MM-DD'. */
  from: string;
  last: string;
  spent: number;
  saved: number;
  left: number;
  fmt: (minor: number) => string;
  /** App lock is on: notifications show no amounts (they appear on the lock screen). */
  locked: boolean;
  /** 3.0.0: the month's forecast, or null when there isn't enough to go on (the forecast line is hidden too). */
  outlook?: { projectedLeft: number; runOut: string | null } | null;
}
export interface Note { at: Date; title: string; body: string }

const atTime = (iso: string, hour: number, addDays = 0) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d + addDays, hour, 0, 0);
};
const dayDiff = (a: Date, b: Date) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86_400_000);

/**
 * The month-end summary (pure, unit-tested): at 20:00 on the last day of the budget month.
 * Null when that moment has already passed.
 */
export function monthEndNote(x: MonthEndInput, now = new Date()): Note | null {
  const at = atTime(x.last, 20);
  if (at.getTime() <= now.getTime()) return null;
  const title = t('Your month in Masrofy');
  if (x.locked) return { at, title, body: t('Your month ends today. Open Masrofy to see how it went.') };
  const body =
    x.left >= 0
      ? t('You spent {spent} and saved {saved}. {left} is left over.', { spent: x.fmt(x.spent), saved: x.fmt(x.saved), left: x.fmt(x.left) })
      : t('You spent {spent} and saved {saved}. You went {over} over your income.', { spent: x.fmt(x.spent), saved: x.fmt(x.saved), over: x.fmt(-x.left) });
  return { at, title, body };
}

/**
 * Every 2 weeks (pure, unit-tested): at 19:00 on day 14 and day 28 of the budget month, how much
 * is left and what that is per day. The next one still ahead and before the last day (the
 * month-end summary covers that day); null when none is left this month.
 */
export function fortnightNote(x: MonthEndInput, now = new Date()): Note | null {
  const end = atTime(x.last, 0);
  for (const days of [14, 28]) {
    const at = atTime(x.from, 19, days);
    if (at.getTime() <= now.getTime() || at.getTime() >= end.getTime()) continue;
    const title = t('Money check');
    if (x.locked) return { at, title, body: t('Open Masrofy to see how much you have left this month.') };
    if (x.left < 0) return { at, title, body: t('You are {amount} over your income this month.', { amount: x.fmt(-x.left) }) };
    const daysLeft = dayDiff(at, end) + 1; // that day included
    return {
      at,
      title,
      body: t('You have {left} left this month: about {perDay} a day for {n} days.', { left: x.fmt(x.left), perDay: x.fmt(Math.trunc(x.left / daysLeft)), n: daysLeft }),
    };
  }
  return null;
}

/** What the forecast note remembers on this phone: was the last look short, and when the last note was set. */
export interface ForecastNoteState { short: boolean; lastAt: number | null }
const WEEK = 7 * 86_400_000;

/**
 * The weekly forecast note (pure, unit-tested). It speaks only when the forecast turns from fine to short,
 * at most once every 7 days, at the next 19:00 inside this budget month; going back to fine cancels it.
 * `note` is undefined when the scheduled one should be left as it is.
 */
export function forecastNoteStep(prev: ForecastNoteState, x: MonthEndInput, now = new Date()): { state: ForecastNoteState; note: Note | null | undefined } {
  const o = x.outlook;
  if (!o) return { state: prev, note: undefined }; // not enough to go on: say nothing new
  if (o.projectedLeft >= 0) return { state: { ...prev, short: false }, note: null };
  if (prev.short) return { state: prev, note: undefined }; // already told about this stretch
  if (prev.lastAt !== null && now.getTime() - prev.lastAt < WEEK) return { state: prev, note: undefined };
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  let at = atTime(today, 19);
  if (at.getTime() <= now.getTime()) at = atTime(today, 19, 1);
  if (at.getTime() > atTime(x.last, 23).getTime()) return { state: prev, note: undefined }; // the month is over by then
  const title = t('Forecast check');
  const body = x.locked
    ? t("Open Masrofy to see this month's forecast.")
    : o.runOut
      ? t('At this pace your money runs out around {date}. Open Masrofy to see what moves it most.', {
          date: atTime(o.runOut, 12).toLocaleDateString(locale(), { day: 'numeric', month: 'long' }),
        })
      : t('At this pace you will be about {amount} short at the end of the month.', { amount: x.fmt(-o.projectedLeft) });
  return { state: { short: true, lastAt: at.getTime() }, note: { at, title, body } };
}

/** 3.11.0: notification ids for planned expenses: their own range, one per plan. */
const PLANNED_ID_BASE = 2_000_000;
const PLANNED_HOUR = 9;
const plannedNotesKey = (uid: number) => `bm-planned-notes:${uid}`;

/**
 * 3.11.0 (pure, unit-tested): one note per planned expense, at 09:00 on its day, asking how it went. Only days
 * still ahead (a plan already due is asked about in the app). With App lock on, no amount on the lock screen.
 */
export function plannedNotes(
  plans: PlannedItem[],
  o: { fmt: (minor: number) => string; catName: (id: number) => string; locked: boolean },
  now = new Date(),
): (Note & { id: number })[] {
  const out: (Note & { id: number })[] = [];
  for (const p of plans) {
    const at = atTime(p.date, PLANNED_HOUR);
    if (at.getTime() <= now.getTime()) continue;
    const name = p.description || o.catName(p.categoryId);
    out.push({
      id: PLANNED_ID_BASE + (p.id % 1_000_000),
      at,
      title: t('Today: {name}', { name }),
      body: o.locked
        ? t('You planned this for today. Open Masrofy to say how it went.')
        : t('You planned {amount}. How much did you spend?', { amount: o.fmt(p.amount) }),
    });
  }
  return out;
}

/** Schedules the planned-expense notes and cancels the ones that no longer apply (cancelled, answered, moved). */
export async function syncPlannedNotes(uid: number, plans: PlannedItem[], o: Parameters<typeof plannedNotes>[1]) {
  if (!isNative()) return;
  const prev = read<{ ids: number[] }>(plannedNotesKey(uid), { ids: [] }).ids;
  const notes = readReminderPrefs(uid).planned ? plannedNotes(plans, o) : [];
  if (prev.length) await LocalNotifications.cancel({ notifications: prev.map((id) => ({ id })) }).catch(() => undefined);
  if (notes.length) {
    const perm = await LocalNotifications.checkPermissions().catch(() => ({ display: 'denied' as const }));
    if (perm.display === 'granted') {
      await LocalNotifications.schedule({
        notifications: notes.map((n) => ({ id: n.id, title: n.title, body: n.body, schedule: { at: n.at, allowWhileIdle: true } })),
      }).catch(() => undefined);
    }
  }
  write(plannedNotesKey(uid), { ids: notes.map((n) => n.id) });
}

/**
 * 6.1.2 "Save on payday" (pure, unit-tested): one note at 09:00 on the next payday for all the goals that ask, or null.
 * With App lock on it names no goal and no amount.
 */
export function paydayNote(goals: Goal[], startDay: number, o: { fmt: (minor: number) => string; locked: boolean }, now = new Date()): Note | null {
  const asking = goals.filter((g) => g.askPayday && g.monthly > 0 && (g.balance ?? 0) < g.target);
  if (!asking.length) return null;
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const at = atTime(periodRange(monthOf(today, startDay), startDay).to, 9);
  const title = t('Save on payday');
  if (o.locked) return { at, title, body: t('Open Masrofy to put your monthly savings in.') };
  const [g] = asking;
  if (asking.length === 1) return { at, title, body: t('Put {amount} into {name}?', { amount: o.fmt(Math.min(g.monthly, g.target - (g.balance ?? 0))), name: g.name }) };
  return { at, title, body: t('{n} goals are waiting for their monthly saving.', { n: asking.length }) };
}

export async function syncPaydayNote(uid: number, goals: Goal[], startDay: number, o: Parameters<typeof paydayNote>[2]) {
  if (!isNative()) return;
  const perm = await LocalNotifications.checkPermissions().catch(() => ({ display: 'denied' as const }));
  if (perm.display === 'granted') await keepOne(PAYDAY_ID, readReminderPrefs(uid).payday ? paydayNote(goals, startDay, o) : null);
}

/** Keeps exactly one of `id` scheduled with today's numbers, or none. */
async function keepOne(id: number, note: Note | null) {
  await LocalNotifications.cancel({ notifications: [{ id }] }).catch(() => undefined);
  if (!note) return;
  await LocalNotifications.schedule({ notifications: [{ id, title: note.title, body: note.body, schedule: { at: note.at, allowWhileIdle: true } }] }).catch(() => undefined);
}

/** The month-end summary and the every-2-weeks money check, with the latest numbers (or cancelled). */
export async function syncMoneyNotes(prefs: ReminderPrefs, input: MonthEndInput | null, uid?: number) {
  if (!isNative()) return;
  await keepOne(MONTH_END_ID, prefs.monthEnd && input ? monthEndNote(input) : null);
  await keepOne(FORTNIGHT_ID, prefs.fortnight && input ? fortnightNote(input) : null);
  if (uid === undefined) return;
  if (!prefs.forecast) {
    await keepOne(FORECAST_ID, null);
    return;
  }
  if (!input) return;
  const prev = read<ForecastNoteState>(forecastKey(uid), { short: false, lastAt: null });
  const { state, note } = forecastNoteStep(prev, input);
  write(forecastKey(uid), state);
  if (note !== undefined) await keepOne(FORECAST_ID, note);
}

const read = <T extends object>(k: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v ? { ...fallback, ...JSON.parse(v) } : fallback;
  } catch {
    return fallback;
  }
};
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* ignore */
  }
};

export const readReminderPrefs = (uid: number): ReminderPrefs => read(prefsKey(uid), DEFAULTS);
function readSent(uid: number): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(sentKey(uid)) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Which notifications to send now. Pure (unit-tested): `sent` holds keys already shown. */
export function remindersToSend(
  alerts: BudgetAlert[],
  due: DueItem[],
  month: string,
  prefs: ReminderPrefs,
  sent: Set<string>,
  catName: (id: number) => string,
): { key: string; title: string; body: string }[] {
  const out: { key: string; title: string; body: string }[] = [];
  if (prefs.budget) {
    for (const a of alerts) {
      const level = a.level === 'warn' ? 'warn' : 'full'; // over budget (exactly 100% is no alert); key kept so old sends still count
      const key = `b:${month}:${a.catId}:${level}`;
      if (sent.has(key)) continue;
      out.push({
        key,
        title: level === 'warn' ? t('{name} is at {pct}% of its budget', { name: a.name, pct: a.pct ?? 80 }) : t('{name} reached its budget', { name: a.name }),
        body: t('Open Masrofy to see this month.'),
      });
    }
  }
  if (prefs.recurring) {
    for (const d of due) {
      const key = `r:${d.ruleId}:${d.date}`;
      if (sent.has(key)) continue;
      out.push({ key, title: t('Recurring expense due: {name}', { name: d.description || catName(d.categoryId) }), body: t('Tap Add or Skip in Masrofy.') });
    }
  }
  return out;
}

let nextId = 1;
/** Sends what's new and keeps the daily reminder in line with the settings. Native only. */
export function useReminders(
  uid: number,
  alerts: BudgetAlert[],
  due: DueItem[],
  month: string,
  catName: (id: number) => string,
  /** Numbers for this budget month; undefined (looking at another month) leaves the scheduled one alone. */
  monthEnd?: MonthEndInput,
) {
  useEffect(() => {
    if (!isNative()) return;
    let stop = false;
    (async () => {
      const perm = await LocalNotifications.checkPermissions().catch(() => ({ display: 'denied' as const }));
      if (stop || perm.display !== 'granted') return;
      const prefs = readReminderPrefs(uid);
      const sent = new Set<string>(readSent(uid));
      const list = remindersToSend(alerts, due, month, prefs, sent, catName);
      if (list.length) {
        const at = new Date(Date.now() + 1500);
        const notifications: LocalNotification[] = list.map((n) => ({ id: nextId++ % 900_000, title: n.title, body: n.body, schedule: { at, allowWhileIdle: true } }));
        await LocalNotifications.schedule({ notifications }).catch(() => undefined);
        list.forEach((n) => sent.add(n.key));
        write(sentKey(uid), [...sent].slice(-300)); // remember only recent ones
      }
      await syncDaily(prefs);
      if (monthEnd) await syncMoneyNotes(prefs, monthEnd, uid);
    })();
    return () => {
      stop = true;
    };
  }, [uid, alerts, due, month, catName, monthEnd]);
}

/** The repeating "Log today's expenses" reminder: on at the chosen time, or cancelled. */
export async function syncDaily(prefs: ReminderPrefs) {
  if (!isNative()) return;
  await LocalNotifications.cancel({ notifications: [{ id: DAILY_ID }] }).catch(() => undefined);
  if (!prefs.daily) return;
  const [h, m] = prefs.dailyTime.split(':').map(Number);
  await (LocalNotifications as unknown as {
    schedule(o: { notifications: { id: number; title: string; body: string; schedule: { on: { hour: number; minute: number }; allowWhileIdle: boolean } }[] }): Promise<unknown>;
  })
    .schedule({
      notifications: [{ id: DAILY_ID, title: t("Log today's expenses"), body: t('A minute now keeps your budget right.'), schedule: { on: { hour: h, minute: m }, allowWhileIdle: true } }],
    })
    .catch(() => undefined);
}

/** Settings → Reminders state (saved per account on this phone). */
export function useReminderPrefs(uid: number) {
  const [prefs, setPrefs] = useState(() => readReminderPrefs(uid));
  const update = async (p: Partial<ReminderPrefs>) => {
    const next = { ...prefs, ...p };
    setPrefs(next);
    write(prefsKey(uid), next);
    if (next.budget || next.recurring || next.daily || next.monthEnd || next.fortnight || next.forecast || next.planned || next.payday) {
      const perm = await LocalNotifications.checkPermissions().catch(() => ({ display: 'denied' as const }));
      if (perm.display !== 'granted') await LocalNotifications.requestPermissions().catch(() => undefined);
    }
    await syncDaily(next);
    // Turned off: cancel that one now. Turned on: scheduled the next time the app has this month's numbers.
    if (isNative() && !next.monthEnd) await keepOne(MONTH_END_ID, null);
    if (isNative() && !next.fortnight) await keepOne(FORTNIGHT_ID, null);
    if (isNative() && !next.forecast) await keepOne(FORECAST_ID, null);
    if (isNative() && !next.payday) await keepOne(PAYDAY_ID, null);
    if (isNative() && !next.planned) await syncPlannedNotes(uid, [], { fmt: String, catName: String, locked: true });
  };
  return [prefs, update] as const;
}
