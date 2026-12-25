import { describe, expect, it } from 'vitest';
import type { BudgetAlert, DueItem } from './domain/calc';
import { forecastNoteStep, fortnightNote, monthEndNote, paydayNote, plannedNotes, remindersToSend, type MonthEndInput, type ReminderPrefs } from './notify';
import { widgetText } from './widget';

const prefs: ReminderPrefs = { budget: true, recurring: true, daily: false, dailyTime: '20:00', monthEnd: true, fortnight: true, forecast: true, planned: true, payday: true };

describe('save on payday note (6.1.2)', () => {
  const goal = { id: 1, name: 'Laptop', target: 100_000, start: 0, monthly: 50_000, sort: 0, balance: 0, askPayday: true };
  const o = { fmt: (m: number) => `${m / 100} EGP`, locked: false };
  const now = new Date(2026, 11, 26, 12, 0);

  it('09:00 on the next payday, with the amount and the goal', () => {
    const n = paydayNote([goal], 25, o, now)!;
    expect(n.at).toEqual(new Date(2027, 0, 25, 9, 0, 0));
    expect(n.body).toBe('Put 500 EGP into Laptop?');
    expect(paydayNote([goal], 1, o, now)!.at).toEqual(new Date(2027, 0, 1, 9, 0, 0));
    expect(paydayNote([{ ...goal, balance: 80_000 }], 1, o, now)!.body).toContain('200 EGP'); // only what is missing
  });

  it('nothing for goals that are off, reached or have no amount; no names or amounts with App lock on', () => {
    expect(paydayNote([{ ...goal, askPayday: false }, { ...goal, balance: 100_000 }, { ...goal, monthly: 0 }], 1, o, now)).toBeNull();
    expect(paydayNote([goal, { ...goal, id: 2 }], 1, o, now)!.body).toBe('2 goals are waiting for their monthly saving.');
    const locked = paydayNote([goal], 1, { ...o, locked: true }, now)!;
    expect(locked.title + locked.body).not.toMatch(/EGP|Laptop/);
  });
});

describe('planned expense notes (3.11.0)', () => {
  const o = { fmt: (m: number) => `${m / 100} EGP`, catName: () => 'Health', locked: false };
  const plans = [
    { id: 4, date: '2026-12-10', amount: 50000, categoryId: 1, description: 'Dentist' },
    { id: 5, date: '2026-12-12', amount: 20000, categoryId: 1, description: '' },
    { id: 6, date: '2026-12-08', amount: 100, categoryId: 1, description: 'Already due' },
  ];
  const now = new Date(2026, 11, 9, 12, 0);

  it('one note at 09:00 on each day still ahead, with its own id; none for days already here', () => {
    const notes = plannedNotes(plans, o, now);
    expect(notes.map((n) => n.id)).toEqual([2_000_004, 2_000_005]);
    expect(notes[0].at).toEqual(new Date(2026, 11, 10, 9, 0, 0));
    expect(notes[0].title).toBe('Today: Dentist');
    expect(notes[0].body).toContain('500 EGP');
    expect(notes[1].title).toBe('Today: Health'); // no note: the category names it
  });

  it('the morning of the day itself, after 09:00, is left to the app (no late note)', () => {
    expect(plannedNotes(plans, o, new Date(2026, 11, 10, 9, 30)).map((n) => n.id)).toEqual([2_000_005]);
  });

  it('with App lock on, no amount on the lock screen', () => {
    const [n] = plannedNotes(plans, { ...o, locked: true }, now);
    expect(n.body).not.toContain('EGP');
  });
});
const alerts = [
  { catId: 1, name: 'Food', level: 'warn', pct: 85, over: 0 },
  { catId: 2, name: 'Transport', level: 'over', pct: 120, over: 500 },
] as BudgetAlert[];
const due: DueItem[] = [{ ruleId: 7, date: '2026-11-22', amount: 30000, categoryId: 3, description: 'Rent' }];
const cat = (id: number) => (id === 3 ? 'Home' : '?');

describe('weekly forecast note', () => {
  const fmt = (m: number) => `${m / 100} EGP`;
  const base: MonthEndInput = { month: '2026-11', from: '2026-11-01', last: '2026-11-30', spent: 0, saved: 0, left: 0, fmt, locked: false };
  const fresh = { short: false, lastAt: null };
  const now = new Date(2026, 10, 10, 12, 0);

  it('says nothing new without a forecast, and cancels when the month looks fine', () => {
    expect(forecastNoteStep(fresh, { ...base, outlook: null }, now)).toEqual({ state: fresh, note: undefined });
    const ok = forecastNoteStep({ short: true, lastAt: 1 }, { ...base, outlook: { projectedLeft: 500, runOut: null } }, now);
    expect(ok).toEqual({ state: { short: false, lastAt: 1 }, note: null });
  });

  it('turning short schedules one note at the next 19:00, with the amount or the run-out day', () => {
    const s = forecastNoteStep(fresh, { ...base, outlook: { projectedLeft: -25000, runOut: null } }, now);
    expect(s.note!.at).toEqual(new Date(2026, 10, 10, 19, 0));
    expect(s.note!.body).toBe('At this pace you will be about 250 EGP short at the end of the month.');
    expect(s.state).toEqual({ short: true, lastAt: new Date(2026, 10, 10, 19, 0).getTime() });
    // after 19:00 it goes to tomorrow
    expect(forecastNoteStep(fresh, { ...base, outlook: { projectedLeft: -1, runOut: null } }, new Date(2026, 10, 10, 20, 0)).note!.at).toEqual(new Date(2026, 10, 11, 19, 0));
    expect(forecastNoteStep(fresh, { ...base, outlook: { projectedLeft: -1, runOut: '2026-11-24' } }, now).note!.body).toMatch(/runs out around/);
  });

  it('only once per stretch, at most once a week, never after the month, no amounts when locked', () => {
    const short = { ...base, outlook: { projectedLeft: -100, runOut: null } };
    expect(forecastNoteStep({ short: true, lastAt: 0 }, short, now).note).toBeUndefined();
    const threeDaysAgo = now.getTime() - 3 * 86_400_000;
    expect(forecastNoteStep({ short: false, lastAt: threeDaysAgo }, short, now).note).toBeUndefined();
    const eightDaysAgo = now.getTime() - 8 * 86_400_000;
    expect(forecastNoteStep({ short: false, lastAt: eightDaysAgo }, short, now).note).toBeTruthy();
    expect(forecastNoteStep(fresh, short, new Date(2026, 10, 30, 20, 0)).note).toBeUndefined();
    expect(forecastNoteStep(fresh, { ...short, locked: true }, now).note!.body).not.toMatch(/EGP/);
  });
});

describe('reminders (local notifications)', () => {
  it('one per budget alert level per month, and one per due recurring expense', () => {
    const out = remindersToSend(alerts, due, '2026-11', prefs, new Set(), cat);
    expect(out.map((o) => o.key)).toEqual(['b:2026-11:1:warn', 'b:2026-11:2:full', 'r:7:2026-11-22']);
    expect(out[0].title).toBe('Food is at 85% of its budget');
    expect(out[1].title).toBe('Transport reached its budget');
    expect(out[2].title).toBe('Recurring expense due: Rent');
  });
  it('never twice', () => {
    const sent = new Set(['b:2026-11:1:warn', 'r:7:2026-11-22']);
    expect(remindersToSend(alerts, due, '2026-11', prefs, sent, cat).map((o) => o.key)).toEqual(['b:2026-11:2:full']);
    // a new month starts again
    expect(remindersToSend(alerts, [], '2026-12', prefs, sent, cat)).toHaveLength(2);
  });
  it('money notes: every 2 weeks (day 14 and 28) and on the last evening, never in the past', () => {
    const fmt = (m: number) => `${m / 100} EGP`;
    // Budget month 1–30 Nov.
    const x: MonthEndInput = { month: '2026-11', from: '2026-11-01', last: '2026-11-30', spent: 120000, saved: 30000, left: 45000, fmt, locked: false };
    const early = new Date(2026, 10, 5, 12, 0);
    const f1 = fortnightNote(x, early)!;
    expect(f1.at).toEqual(new Date(2026, 10, 15, 19, 0)); // day 14 after the 1st
    expect(f1.body).toBe('You have 450 EGP left this month: about 28.12 EGP a day for 16 days.');
    expect(fortnightNote(x, new Date(2026, 10, 16, 9, 0))!.at).toEqual(new Date(2026, 10, 29, 19, 0)); // day 28
    expect(fortnightNote(x, new Date(2026, 10, 29, 20, 0))).toBeNull(); // none left this month
    expect(fortnightNote({ ...x, left: -500 }, early)!.body).toBe('You are 5 EGP over your income this month.');

    const end = monthEndNote(x, early)!;
    expect(end.at).toEqual(new Date(2026, 10, 30, 20, 0));
    expect(end.body).toBe('You spent 1200 EGP and saved 300 EGP. 450 EGP is left over.');
    expect(monthEndNote(x, new Date(2026, 10, 30, 21, 0))).toBeNull();
    expect(monthEndNote({ ...x, left: -1000 }, early)!.body).toBe('You spent 1200 EGP and saved 300 EGP. You went 10 EGP over your income.');
  });

  it('App lock on: no amounts in notifications or on the widget (they show without unlocking)', () => {
    const fmt = (m: number) => `${m / 100} EGP`;
    const x: MonthEndInput = { month: '2026-11', from: '2026-11-01', last: '2026-11-30', spent: 1, saved: 1, left: 45000, fmt, locked: true };
    const early = new Date(2026, 10, 5, 12, 0);
    expect(fortnightNote(x, early)!.body).not.toMatch(/EGP/);
    expect(monthEndNote(x, early)!.body).not.toMatch(/EGP/);
    const w = widgetText({ perDay: 2000, days: 10, left: 20000, income: 50000, projectedLeft: -100, fmt }, true);
    expect(w.value).toBe('');
    expect(w).toMatchObject({ short: '', tone: 'none', mPct: -1, mPctText: '', mUsed: '', mDays: '10 days left' });
    // No hint of the month's state either (not even "Heading over").
    expect(w.mStatus).toBe('Open Masrofy to see your month.');
    expect(JSON.stringify(w)).not.toMatch(/EGP|%/);
  });

  it('the widget: left today, or over budget, or nothing when signed out', () => {
    const fmt = (m: number) => `${m / 100} EGP`;
    const base = { income: 50000, projectedLeft: null, fmt };
    expect(widgetText({ perDay: 2000, days: 10, left: 20000, ...base }, false)).toEqual({
      title: 'Left today',
      value: '20 EGP',
      sub: '200 EGP left · 10 days to go',
      add: 'Add expense',
      short: '20 EGP',
      shortLabel: 'left today',
      tone: 'ok',
      mTitle: 'This month',
      mDays: '10 days left',
      mPct: 60,
      mPctText: '60%',
      mUsed: '300 EGP of 500 EGP',
      mStatus: 'On track',
    });
    expect(widgetText({ perDay: 2000, days: 1, left: 2000, ...base }, false)).toMatchObject({ sub: '20 EGP left · last day', mDays: 'Last day' });
    expect(widgetText({ perDay: -100, days: 3, left: -300, ...base }, false)).toMatchObject({ title: 'Over budget', value: '3 EGP', short: '3 EGP', shortLabel: 'over', tone: 'over', mStatus: 'Over budget', mPct: 100, mPctText: '101%' });
    expect(widgetText(null, false)).toMatchObject({ title: 'Masrofy', value: '', short: '', tone: 'none', mPct: -1, shortLabel: 'Sign in' });
  });

  it('3.1.0 widgets: heading over, whole amounts on the 1×1, no income set', () => {
    const fmt = (m: number) => `${m / 100} EGP`;
    // The forecast says the month ends short: amber, "Heading over".
    expect(widgetText({ perDay: 1550, days: 8, left: 12400, income: 50000, projectedLeft: -3000, fmt }, false)).toMatchObject({ tone: 'warn', mStatus: 'Heading over', short: '15 EGP', value: '15.5 EGP' });
    // No budget set: no ring, a hint instead of "x of 0".
    expect(widgetText({ perDay: 0, days: 8, left: 0, income: 0, projectedLeft: null, fmt }, false)).toMatchObject({ mPct: -1, mPctText: '', mUsed: 'Set your income on the Budget tab.' });
  });

  it('respects the settings', () => {
    expect(remindersToSend(alerts, due, '2026-11', { ...prefs, budget: false }, new Set(), cat).map((o) => o.key)).toEqual(['r:7:2026-11-22']);
    expect(remindersToSend(alerts, due, '2026-11', { ...prefs, recurring: false }, new Set(), cat)).toHaveLength(2);
  });
});
