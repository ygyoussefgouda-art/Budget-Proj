/** Light / dark mode, remembered per device. Default: dark. */
export type ThemePref = 'dark' | 'light' | 'system';

const KEY = 'sb-theme';
const media = () => window.matchMedia?.('(prefers-color-scheme: light)');

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'light' || v === 'dark' || v === 'system') return v;
  } catch {
    /* storage blocked: fall back to default */
  }
  return 'dark';
}

/**
 * Themes, saved on the account. Racing Green is the default (its colours, light mode, icon and splash never change).
 * 3.3.0 added Dark Aero (fixed dark blue-teal Vista-style glass). 3.4.0 (owner: "remove accent colours and make them
 * all stand-alone themes, with unique names"): the four accents became themes with their own palette and surface
 * style, each with light and dark versions: Midnight Ink (was blue), Velvet (mauve), Graphite (slate), Espresso
 * (coffee). Server migration 021 moved saved accents to their theme. CSS: `:root[data-look=…]` at the end of
 * styles.css; Racing Green needs no attribute.
 */
export const THEMES = ['racing-green', 'dark-aero', 'midnight-ink', 'velvet', 'graphite', 'espresso'] as const;
export type AppTheme = (typeof THEMES)[number];
export const isAppTheme = (v: unknown): v is AppTheme => typeof v === 'string' && (THEMES as readonly string[]).includes(v);

/**
 * For the picker (labels are translated where shown) and the phone's status bar. The swatch shows the theme's deep
 * colour with its highlight as the lower-right half. `light` = has a light version (`null` = always dark).
 */
export const THEME_INFO: Record<AppTheme, { label: string; band: string; soft: string; dark: string; light: string | null }> = {
  'racing-green': { label: 'Racing Green', band: '#004225', soft: '#8fb59c', dark: '#09110d', light: '#eef2ef' },
  'dark-aero': { label: 'Dark Aero', band: '#0a1418', soft: '#5ccfcb', dark: '#0a1418', light: null },
  'midnight-ink': { label: 'Midnight Ink', band: '#1c3150', soft: '#9cbcf0', dark: '#0a0f1c', light: '#f1f4f9' },
  velvet: { label: 'Velvet', band: '#4a2c45', soft: '#d4b3cb', dark: '#140c13', light: '#f7f0f5' },
  graphite: { label: 'Graphite', band: '#2e3a40', soft: '#b5c3ca', dark: '#0e1113', light: '#eef0f2' },
  espresso: { label: 'Espresso', band: '#3f2f22', soft: '#dcc8a4', dark: '#120d09', light: '#f6f1ea' },
};
export const themeSwatch = (v: AppTheme) => `linear-gradient(135deg, ${THEME_INFO[v].band} 0 55%, ${THEME_INFO[v].soft} 55% 100%)`;
export const hasLightMode = (v: AppTheme) => THEME_INFO[v].light !== null;

const LOOK_KEY = 'sb-look';
/** Before 3.4.0 this device kept the accent; its theme is the best first paint until /auth/me answers. */
const OLD_ACCENT_THEME: Record<string, AppTheme> = { blue: 'midnight-ink', mauve: 'velvet', slate: 'graphite', coffee: 'espresso' };
function savedLook(): AppTheme {
  try {
    const v = localStorage.getItem(LOOK_KEY);
    if (isAppTheme(v)) return v;
    const old = OLD_ACCENT_THEME[localStorage.getItem('sb-accent') ?? ''];
    if (old) return old;
  } catch {
    /* storage blocked: Racing Green */
  }
  return 'racing-green';
}
let look: AppTheme = savedLook();
export const currentLook = () => look;

export function applyTheme(pref: ThemePref = getThemePref()) {
  const info = THEME_INFO[look];
  // A theme without a light version (Dark Aero) is always dark.
  const light = info.light !== null && (pref === 'light' || (pref === 'system' && !!media()?.matches));
  document.documentElement.setAttribute('data-theme', light ? 'light' : 'dark');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? (info.light as string) : info.dark);
}

export function setThemePref(pref: ThemePref) {
  try {
    localStorage.setItem(KEY, pref);
  } catch {
    /* still applies for this visit */
  }
  applyTheme(pref);
}

/** Applies the theme (undefined = this device's copy) and light/dark on top of it. */
export function applyLook(theme?: string | null) {
  look = isAppTheme(theme) ? theme : theme === undefined ? savedLook() : 'racing-green';
  const root = document.documentElement;
  if (look === 'racing-green') root.removeAttribute('data-look');
  else root.setAttribute('data-look', look);
  root.removeAttribute('data-accent'); // 3.4.0: accents are gone
  try {
    localStorage.setItem(LOOK_KEY, look);
    localStorage.removeItem('sb-accent');
  } catch {
    /* still applies for this visit */
  }
  applyTheme();
}

/**
 * Dark Aero's glass falls back to solid tinted surfaces on low-end phones (reduced transparency, reduced motion
 * and missing backdrop-filter are handled in CSS). Few cores or little memory is the signal.
 */
export function markLowEnd() {
  const n = navigator as Navigator & { deviceMemory?: number };
  const low = (n.deviceMemory !== undefined && n.deviceMemory <= 3) || (n.hardwareConcurrency !== undefined && n.hardwareConcurrency <= 4);
  if (low) document.documentElement.setAttribute('data-lite', '');
}

/** Follow the phone's setting live while "System" is chosen. */
export function watchSystemTheme() {
  media()?.addEventListener?.('change', () => {
    if (getThemePref() === 'system') applyTheme('system');
  });
}
