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
 * 3.4.0 (owner: "remove accent colours and make them all stand-alone themes, with unique names"): the four accents
 * became themes with their own palette and surface style, each with light and dark versions: Midnight Ink (was blue),
 * Velvet (mauve), Graphite (slate), Espresso (coffee). Server migration 021 moved saved accents to their theme.
 * 3.5.0: icons follow the theme (the theme's own tones) and, in the Android app, so does the launcher icon.
 * 3.6.9 (owner: "entirely remove the Aero themes"): Dark Aero and Frutiger Aero are gone; migration 023 moved them to Racing Green.
 * CSS: `:root[data-look=…]` at the end of styles.css; Racing Green needs no attribute.
 */
export const THEMES = ['racing-green', 'midnight-ink', 'velvet', 'graphite', 'espresso'] as const;
export type AppTheme = (typeof THEMES)[number];
export const isAppTheme = (v: unknown): v is AppTheme => typeof v === 'string' && (THEMES as readonly string[]).includes(v);

/**
 * For the picker (labels are translated where shown) and the phone's status bar. The swatch shows the theme's deep
 * colour with its highlight as the lower-right half. `dark` / `light` = the status-bar colour in each mode.
 */
export const THEME_INFO: Record<AppTheme, { label: string; band: string; soft: string; dark: string; light: string }> = {
  'racing-green': { label: 'Racing Green', band: '#004225', soft: '#8fb59c', dark: '#09110d', light: '#eef2ef' },
  'midnight-ink': { label: 'Midnight Ink', band: '#1c3150', soft: '#9cbcf0', dark: '#0a0f1c', light: '#f1f4f9' },
  velvet: { label: 'Velvet', band: '#4a2c45', soft: '#d4b3cb', dark: '#140c13', light: '#f7f0f5' },
  graphite: { label: 'Graphite', band: '#2e3a40', soft: '#b5c3ca', dark: '#0e1113', light: '#eef0f2' },
  espresso: { label: 'Espresso', band: '#3f2f22', soft: '#dcc8a4', dark: '#120d09', light: '#f6f1ea' },
};
export const themeSwatch = (v: AppTheme) => `linear-gradient(135deg, ${THEME_INFO[v].band} 0 55%, ${THEME_INFO[v].soft} 55% 100%)`;

/**
 * 3.5.0: the tones of category badges (categories without a colour of their own), in list order, per theme, each with
 * its ink (>= 4.5:1). Racing Green keeps its 2.8.1 tones. The quick-action and More tiles use the matching CSS tokens.
 */
export const THEME_TONES: Record<AppTheme, { hex: string; ink: string }[]> = {
  'racing-green': [
    { hex: '#8fb59c', ink: '#06231a' }, { hex: '#c9a7c0', ink: '#2a1226' }, { hex: '#d2be9a', ink: '#2a1e12' }, { hex: '#aab8bf', ink: '#142026' },
    { hex: '#9db4cf', ink: '#0c1a2c' }, { hex: '#c49a7f', ink: '#2b160b' },
    // 3.6.9 (critique: sand and olive read as one colour in the Reports ring): the seventh tone is a muted teal
    { hex: '#8fbfba', ink: '#06231f' },
  ],
  'midnight-ink': [
    { hex: '#9cbcf0', ink: '#0a1630' }, { hex: '#b3c4e0', ink: '#101c30' }, { hex: '#8fa8d8', ink: '#0a1430' }, { hex: '#c0b4e6', ink: '#1a1236' },
    { hex: '#a2c9e0', ink: '#0a2030' }, { hex: '#d6c49a', ink: '#2a1e08' }, { hex: '#9fb7c9', ink: '#0e1c28' },
  ],
  velvet: [
    { hex: '#d9a7c7', ink: '#2a1226' }, { hex: '#e8c1b3', ink: '#2e1610' }, { hex: '#c3a6d9', ink: '#20123a' }, { hex: '#b98fb8', ink: '#24102a' },
    { hex: '#f0b8c8', ink: '#341420' }, { hex: '#cdb4d4', ink: '#22142a' }, { hex: '#d8b8a8', ink: '#2c1a10' },
  ],
  graphite: [
    { hex: '#b7c4ca', ink: '#141b1f' }, { hex: '#c9c2b5', ink: '#211d16' }, { hex: '#a7b8c9', ink: '#121c26' }, { hex: '#bdb8cc', ink: '#1a1826' },
    { hex: '#c7b3a6', ink: '#241812' }, { hex: '#a9bcbc', ink: '#121e1e' }, { hex: '#b9bdb0', ink: '#1c1e14' },
  ],
  espresso: [
    { hex: '#dcc8a4', ink: '#2a1e12' }, { hex: '#c9a084', ink: '#2a160a' }, { hex: '#e0b98a', ink: '#2e1a06' }, { hex: '#b8a690', ink: '#221a10' },
    { hex: '#d6a878', ink: '#2c1806' }, { hex: '#c4b48c', ink: '#262010' }, { hex: '#e6cfae', ink: '#2c2010' },
  ],
};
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
  const light = pref === 'light' || (pref === 'system' && !!media()?.matches);
  document.documentElement.setAttribute('data-theme', light ? 'light' : 'dark');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? info.light : info.dark);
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

/** Follow the phone's setting live while "System" is chosen. */
export function watchSystemTheme() {
  media()?.addEventListener?.('change', () => {
    if (getThemePref() === 'system') applyTheme('system');
  });
}
