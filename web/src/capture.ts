import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { buildDrafts, type CaptureSource, type Draft } from './domain/drafts';
import { t } from './i18n';
import { BudgetNative, canCapturePayments } from './native';
import { readLock } from './pin';

/**
 * 5.0.0 payment alerts (Android app only). What to listen to is kept on this phone (`bm-capture:<uid>`) and handed
 * to the native side, which keeps only alerts from those apps and senders. The raw text stays on the phone; only an
 * expense the user confirms reaches the server.
 */
export interface CaptureConfig {
  enabled: boolean;
  sources: CaptureSource[];
}
const key = (uid: number) => `bm-capture:${uid}`;
const EMPTY: CaptureConfig = { enabled: false, sources: [] };

export function readCapture(uid: number): CaptureConfig {
  try {
    const v = JSON.parse(localStorage.getItem(key(uid)) ?? 'null') as CaptureConfig | null;
    return v && Array.isArray(v.sources) ? { enabled: !!v.enabled, sources: v.sources } : EMPTY;
  } catch {
    return EMPTY;
  }
}

export async function saveCapture(uid: number, cfg: CaptureConfig) {
  try {
    localStorage.setItem(key(uid), JSON.stringify(cfg));
  } catch {
    /* private mode: applies until the app closes */
  }
  await syncCapture(uid, cfg);
}

/** Tell the phone what to keep, and the notification's words in the user's language. */
export async function syncCapture(uid: number, cfg = readCapture(uid)) {
  if (!(await canCapturePayments())) return;
  const on = cfg.enabled ? cfg.sources.filter((s) => s.enabled) : [];
  await BudgetNative.setCaptureSources({
    packages: on.filter((s) => s.kind === 'app').map((s) => s.match),
    senders: on.filter((s) => s.kind === 'sms').map((s) => s.match),
    // With App lock on, the notification never shows the amount (owner's choice).
    hideAmounts: !!readLock(uid),
    texts: {
      title: t('New payment found'),
      body: t('{amount}. Tap to check it and add it.'),
      bodyHidden: t('Tap to check it and add it.'),
      channel: t('Payments found'),
    },
  }).catch(() => undefined);
}

export const DRAFTS_KEY = ['capture-drafts'];
const NONE: { drafts: Draft[] } = { drafts: [] };

/** Payments found and not yet added or dismissed (always empty in a browser or an older app). */
export function useDrafts(uid: number) {
  return useQuery({
    queryKey: DRAFTS_KEY,
    queryFn: async () => {
      if (!(await canCapturePayments())) return NONE;
      const cfg = readCapture(uid);
      if (!cfg.enabled) return NONE;
      const { items } = await BudgetNative.takeCaptures();
      const { drafts, ignored } = buildDrafts(items, cfg.sources);
      // Codes, offers and balance notices: nothing to add, so the phone forgets them.
      if (ignored.length) void BudgetNative.ackCaptures({ ids: ignored }).catch(() => undefined);
      return { drafts };
    },
    staleTime: 30_000,
  });
}

/** The phone forgets these alerts (added or dismissed). */
export async function forgetAlerts(ids: string[]) {
  await BudgetNative.ackCaptures({ ids }).catch(() => undefined);
}

/** Mounted once while signed in: keeps the phone's list of sources current and the drafts fresh. */
export function useCaptureSync(uid: number) {
  const qc = useQueryClient();
  useEffect(() => {
    let off = false;
    const subs: Promise<{ remove: () => Promise<void> }>[] = [];
    void canCapturePayments().then((ok) => {
      if (!ok || off) return;
      void syncCapture(uid);
      subs.push(BudgetNative.addListener('captured', () => void qc.invalidateQueries({ queryKey: DRAFTS_KEY })));
    });
    return () => {
      off = true;
      subs.forEach((s) => void s.then((h) => h.remove()));
    };
  }, [uid, qc]);
}
