import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

/**
 * Everything that only works inside the Android app goes through here, so the same web build runs
 * in a normal browser (where isNative() is false and none of this is called) and in the APK.
 * Plugins are reached by name (no extra plugin packages in the web app); the APK ships the plugins.
 */
export const isNative = () => Capacitor.isNativePlatform();
export const isAndroid = () => Capacitor.getPlatform() === 'android';

type PermissionState = 'granted' | 'denied' | 'prompt' | 'prompt-with-rationale';

// ---------- Masrofy's own plugin (mobile/android/.../BudgetNativePlugin.java) ----------
interface BudgetNativePlugin {
  getInstalledVersion(): Promise<{ versionCode: number; versionName: string }>;
  canInstall(): Promise<{ value: boolean }>;
  openInstallSettings(): Promise<void>;
  openAppSettings(): Promise<void>;
  download(o: { url: string; sha256: string; size: number }): Promise<{ path: string; versionCode: number }>;
  cancelDownload(): Promise<void>;
  install(o: { path: string }): Promise<void>;
  cleanup(): Promise<void>;
  biometricStatus(): Promise<{ available: boolean; reason: 'ok' | 'none_enrolled' | 'no_hardware' | 'unavailable' }>;
  biometricVerify(o: { title: string; subtitle?: string; cancel?: string }): Promise<{ verified: boolean; code?: number; message?: string }>;
  /** Home-screen widget text (1.2.0+; older app versions don't have it; 3.1.0 APK reads the 1×1 and 2×2 fields too). */
  updateWidget(o: import('./widget').WidgetText & Partial<import('./widget').WidgetColors>): Promise<void>;
  addListener(event: 'downloadProgress', fn: (p: { received: number; total: number }) => void): Promise<PluginListenerHandle>;
  /** 3.0.0: a picture shared into the app is waiting (3.0.0 APK; older versions never send it). */
  addListener(event: 'sharedImage', fn: (p: { error?: string }) => void): Promise<PluginListenerHandle>;
  takeSharedImage(): Promise<{ data?: string; mime?: string }>;
  /** 3.5.0: the launcher icon follows the theme (switched when the app goes to the background). Older APKs lack it. */
  setAppIcon(o: { theme: string }): Promise<void>;
  /** 3.11.0 (versionCode 20): open the phone's calendar app on a filled-in all-day event. Older APKs lack it. */
  addCalendarEvent(o: { title: string; date: string; notes: string }): Promise<{ opened: boolean }>;
  // 5.0.0 (versionCode 25) payment alerts: notifications and SMS from the apps and senders the user picked.
  captureStatus(): Promise<{ notificationAccess: boolean; sms: 'granted' | 'denied' | 'prompt'; pending: number }>;
  openNotificationAccess(): Promise<void>;
  requestSms(): Promise<{ sms: 'granted' | 'denied' | 'prompt' }>;
  setCaptureSources(o: { packages: string[]; senders: string[]; hideAmounts: boolean; texts: { title: string; body: string; bodyHidden: string; channel: string } }): Promise<void>;
  recentApps(): Promise<{ apps: { package: string; label: string; time: number }[] }>;
  takeCaptures(): Promise<{ items: CapturedAlert[] }>;
  ackCaptures(o: { ids: string[] }): Promise<void>;
  clearCaptures(): Promise<void>;
  addListener(event: 'captured', fn: (p: { pending: number }) => void): Promise<PluginListenerHandle>;
  // 5.6.0 (versionCode 31) quick add from anywhere: the "Add expense" notification and the Quick Settings tile.
  setQuickAddNotice(o: { on: boolean; title?: string; text?: string; action?: string; channel?: string }): Promise<{ shown: boolean }>;
  requestAddTile(o: { label: string }): Promise<{ result: 'added' | 'already' | 'not_added' | 'unsupported' }>;
}
/** 5.0.0: one payment alert as the phone kept it (raw text; it never leaves the phone). */
export interface CapturedAlert { id: string; kind: 'app' | 'sms'; source: string; text: string; time: number }
export const BudgetNative = registerPlugin<BudgetNativePlugin>('BudgetNative');

/** 5.0.0: first APK that can read payment alerts. */
const CAPTURE_VERSION_CODE = 25;
let captureCheck: Promise<boolean> | null = null;
/** False in a browser and in older APKs (the Payment alerts settings then explain that an update is needed). */
export function canCapturePayments(): Promise<boolean> {
  if (!isAndroid() || !isNative()) return Promise.resolve(false);
  captureCheck ??= BudgetNative.getInstalledVersion()
    .then((v) => v.versionCode >= CAPTURE_VERSION_CODE)
    .catch(() => false);
  return captureCheck;
}

/** 5.6.0: first APK with the Quick Settings tile and the "Add expense" notification. */
const QUICK_ADD_VERSION_CODE = 31;
let quickAddCheck: Promise<boolean> | null = null;
/** False in a browser and in older APKs. */
export function canQuickAdd(): Promise<boolean> {
  if (!isAndroid() || !isNative()) return Promise.resolve(false);
  quickAddCheck ??= BudgetNative.getInstalledVersion()
    .then((v) => v.versionCode >= QUICK_ADD_VERSION_CODE)
    .catch(() => false);
  return quickAddCheck;
}

/** First APK with addCalendarEvent. */
const CALENDAR_VERSION_CODE = 20;
let calendarCheck: Promise<boolean> | null = null;
/** 3.11.0: can this app hand a plan to the phone's calendar? False in a browser and in older APKs. */
export function canAddToCalendar(): Promise<boolean> {
  if (!isAndroid() || !isNative()) return Promise.resolve(false);
  calendarCheck ??= BudgetNative.getInstalledVersion()
    .then((v) => v.versionCode >= CALENDAR_VERSION_CODE)
    .catch(() => false);
  return calendarCheck;
}
/** 3.11.0: open the phone's calendar on a new all-day event. Resolves false when nothing could take it. */
export async function addToCalendar(o: { title: string; date: string; notes: string }): Promise<boolean> {
  if (!(await canAddToCalendar())) return false;
  try {
    return (await BudgetNative.addCalendarEvent(o)).opened;
  } catch {
    return false;
  }
}

/** 3.5.0: ask the Android app to use this theme's launcher icon; a no-op in a browser or an older APK. */
export function setAppIcon(theme: string) {
  if (!isNative()) return;
  BudgetNative.setAppIcon({ theme }).catch(() => {
    /* older app version: keeps its one icon */
  });
}

// ---------- Capacitor plugins bundled in the APK (only the methods we use) ----------
interface CameraPlugin {
  getPhoto(o: { quality: number; resultType: 'base64'; source: 'CAMERA' | 'PHOTOS' | 'PROMPT'; width?: number; correctOrientation?: boolean; saveToGallery?: boolean }): Promise<{ base64String?: string; format: string }>;
  checkPermissions(): Promise<{ camera: PermissionState; photos: PermissionState }>;
  requestPermissions(o?: { permissions: ('camera' | 'photos')[] }): Promise<{ camera: PermissionState; photos: PermissionState }>;
}
export const Camera = registerPlugin<CameraPlugin>('Camera');

export interface LocalNotification { id: number; title: string; body: string; schedule?: { at: Date; allowWhileIdle?: boolean }; extra?: Record<string, unknown> }
interface LocalNotificationsPlugin {
  schedule(o: { notifications: LocalNotification[] }): Promise<unknown>;
  cancel(o: { notifications: { id: number }[] }): Promise<void>;
  getPending(): Promise<{ notifications: { id: number }[] }>;
  checkPermissions(): Promise<{ display: PermissionState }>;
  requestPermissions(): Promise<{ display: PermissionState }>;
  addListener(event: 'localNotificationActionPerformed', fn: (a: { notification: { extra?: Record<string, unknown> } }) => void): Promise<PluginListenerHandle>;
}
export const LocalNotifications = registerPlugin<LocalNotificationsPlugin>('LocalNotifications');

interface HapticsPlugin {
  impact(o: { style: 'LIGHT' | 'MEDIUM' | 'HEAVY' }): Promise<void>;
  /** 2.7.0: the platform's own success / warning patterns (Capacitor Haptics). */
  notification(o: { type: 'SUCCESS' | 'WARNING' | 'ERROR' }): Promise<void>;
}
const Haptics = registerPlugin<HapticsPlugin>('Haptics');

interface AppPlugin {
  addListener(event: 'backButton', fn: (e: { canGoBack: boolean }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'appUrlOpen', fn: (e: { url: string }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'resume', fn: () => void): Promise<PluginListenerHandle>;
  exitApp(): Promise<void>;
  minimizeApp(): Promise<void>;
}
export const App = registerPlugin<AppPlugin>('App');

interface FilesystemPlugin {
  writeFile(o: { path: string; data: string; directory: 'DOCUMENTS' | 'CACHE'; recursive?: boolean }): Promise<{ uri: string }>;
}
const Filesystem = registerPlugin<FilesystemPlugin>('Filesystem');
interface SharePlugin {
  share(o: { title?: string; text?: string; files?: string[]; dialogTitle?: string }): Promise<unknown>;
}
const Share = registerPlugin<SharePlugin>('Share');

// ---------- small helpers used around the app ----------

/**
 * 2.7.0: haptics are on by default (owner's choice) and can be switched off in Settings (saved on this device).
 * Only meaningful moments buzz: a save, a swipe action, a win (success) and going over a budget (warning).
 */
const HAPTICS_KEY = 'sb-haptics';
export function hapticsOn(): boolean {
  try {
    return localStorage.getItem(HAPTICS_KEY) !== 'off';
  } catch {
    return true;
  }
}
export function setHapticsOn(on: boolean) {
  try {
    localStorage.setItem(HAPTICS_KEY, on ? 'on' : 'off');
  } catch {
    /* still applies for this visit */
  }
}

/** A short buzz (save, swipe to delete/edit). Native haptics in the app, vibrate() in the browser. */
export function haptic(style: 'LIGHT' | 'MEDIUM' = 'LIGHT') {
  if (!hapticsOn()) return;
  if (isNative()) void Haptics.impact({ style }).catch(() => undefined);
  else if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.(style === 'LIGHT' ? 12 : 25);
}

/** A win (goal reached, debt cleared) or a warning (a category just went over its budget). */
export function hapticPattern(kind: 'success' | 'warning') {
  if (!hapticsOn()) return;
  if (isNative()) void Haptics.notification({ type: kind === 'success' ? 'SUCCESS' : 'WARNING' }).catch(() => haptic('MEDIUM'));
  else if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.(kind === 'success' ? [14, 60, 22] : [30, 50, 30]);
}

/**
 * 3.0.0: share a bit of text (a group invite). The Android share sheet in the app, the browser's own share
 * where there is one, otherwise copied to the clipboard. Says which happened, so the screen can say "Copied".
 */
export async function shareText(text: string, title: string): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if (isNative()) {
      await Share.share({ title, text, dialogTitle: title });
      return 'shared';
    }
    if (typeof navigator !== 'undefined' && navigator.share) {
      await navigator.share({ title, text });
      return 'shared';
    }
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch (e) {
    // Closing the share sheet isn't a failure worth a message.
    if ((e as Error)?.name === 'AbortError') return 'shared';
    try {
      await navigator.clipboard.writeText(text);
      return 'copied';
    } catch {
      return 'failed';
    }
  }
}

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

/**
 * Save a file the user asked for (export, backup). In the app: into the cache and open the share
 * sheet (save to Files, Drive, WhatsApp...). In the browser: a normal download.
 */
export async function saveFile(blob: Blob, filename: string) {
  if (isNative()) {
    const { uri } = await Filesystem.writeFile({ path: `exports/${filename}`, data: await toBase64(blob), directory: 'CACHE', recursive: true });
    await Share.share({ title: filename, files: [uri], dialogTitle: filename });
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Take or pick a receipt photo in the app; returns a File ready for the normal upload, or null if cancelled. */
export async function nativeReceiptPhoto(source: 'CAMERA' | 'PHOTOS'): Promise<File | null> {
  try {
    const p = await Camera.getPhoto({ quality: 80, resultType: 'base64', source, width: 1600, correctOrientation: true, saveToGallery: false });
    if (!p.base64String) return null;
    const bytes = Uint8Array.from(atob(p.base64String), (c) => c.charCodeAt(0));
    const type = p.format === 'png' ? 'image/png' : p.format === 'webp' ? 'image/webp' : 'image/jpeg';
    return new File([bytes], `receipt.${p.format || 'jpg'}`, { type });
  } catch {
    return null; // cancelled or no permission
  }
}
