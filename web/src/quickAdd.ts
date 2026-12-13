import { useEffect, useSyncExternalStore } from 'react';
import { t } from './i18n';
import { BudgetNative, canQuickAdd, LocalNotifications } from './native';

/**
 * 5.6.0 quick add from anywhere (Android app, versionCode 31+). The Quick Settings tile needs nothing from here
 * except the system's "add this tile" dialog; the quiet "Add expense" notification is a choice kept on this phone
 * (off by default) and shown again each time the app starts, so its texts follow the app language.
 */
const KEY = 'bm-quick-note';
const EVENT = 'bm-quick-note';

export function quickNoteOn(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}

function store(on: boolean) {
  try {
    if (on) localStorage.setItem(KEY, 'on');
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode: for this visit only */
  }
  window.dispatchEvent(new Event(EVENT));
}

const texts = () => ({
  title: t('Masrofy'),
  text: t('Tap to add an expense'),
  action: t('Add expense'),
  channel: t('Quick add'),
});

/** Turn the notification on or off. Asks for the notification permission first; false when it can't be shown. */
export async function setQuickNote(on: boolean): Promise<boolean> {
  if (!(await canQuickAdd())) return false;
  if (on) {
    const perm = await LocalNotifications.checkPermissions().catch(() => ({ display: 'denied' as const }));
    const ok = perm.display === 'granted' || (await LocalNotifications.requestPermissions().catch(() => ({ display: 'denied' as const }))).display === 'granted';
    if (!ok) return false;
  }
  const r = await BudgetNative.setQuickAddNotice({ on, ...texts() }).catch(() => ({ shown: false }));
  store(on && r.shown);
  return on ? r.shown : true;
}

/** On app start (and when the language changes): show it again with today's texts, if it is on. */
export function useQuickNoteSync(lang: string) {
  useEffect(() => {
    if (!quickNoteOn()) return;
    void canQuickAdd().then((ok) => {
      if (ok) void BudgetNative.setQuickAddNotice({ on: true, ...texts() }).catch(() => undefined);
    });
  }, [lang]);
}

const subscribe = (fn: () => void) => {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
};
export const useQuickNote = () => useSyncExternalStore(subscribe, quickNoteOn, () => false);

/** The system's "Add this tile to Quick Settings?" dialog (Android 13+). */
export async function addQuickTile(): Promise<'added' | 'already' | 'not_added' | 'unsupported'> {
  if (!(await canQuickAdd())) return 'unsupported';
  return (await BudgetNative.requestAddTile({ label: t('Add expense') }).catch(() => ({ result: 'unsupported' as const }))).result;
}
