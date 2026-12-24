/** Light / dark mode, remembered per device. Default: follow the phone (5.0.5). */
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
  return 'system';
}

/**
 * Themes, saved on the account. Racing Green is the default (recoloured in 6.0.0).
 * 3.4.0 (owner: "remove accent colours and make them all stand-alone themes, with unique names"): the four accents
 * became themes with their own palette and surface style, each with light and dark versions: Midnight Ink (was blue),
 * Velvet (mauve), Crimson (slate), Espresso (coffee). Server migration 021 moved saved accents to their theme.
 * 3.5.0: icons follow the theme (the theme's own tones) and, in the Android app, so does the launcher icon.
 * 3.6.9 (owner: "entirely remove the Aero themes"): Dark Aero and Frutiger Aero are gone; migration 023 moved them to Racing Green.
 * After 3.6.9 (owner): Denim added (migration 024), then "remove midnight purple entirely and replace it with denim":
 * Midnight Ink is gone and its accounts moved to Denim (migration 025). A device still holding it shows Denim.
 * CSS: `:root[data-look=…]` at the end of styles.css; Racing Green needs no attribute.
 */
// 3.9.10 (owner picked it from five ideas): Sea Glass (migration 026)
// After 3.9.10 (owner: "remove velvet and make it a dark purple"): Velvet is gone, Aubergine Ink takes its place (migration 027)
// 5.0.7 (owner: "remove espresso from everywhere"): Espresso is gone; its accounts moved to Denim, now khaki (migration 034)
// 5.4.0 (owner picked it from ten ideas): Saffron replaces Aubergine Ink (migration 036)
// 6.0.0 (owner): four themes, each with a primary and a secondary colour. Denim's accounts moved to Silver and Saffron's to Racing Green (migration 038)
export const THEMES = ['racing-green', 'crimson', 'sea-glass', 'silver'] as const;
/** Removed themes and their replacement, for this device's saved copy before /auth/me answers. */
const RETIRED_THEMES: Record<string, AppTheme> = {
  'midnight-ink': 'silver', espresso: 'silver', denim: 'silver', velvet: 'racing-green', aubergine: 'racing-green', saffron: 'racing-green', 'dark-aero': 'racing-green', 'frutiger-aero': 'racing-green',
};
export type AppTheme = (typeof THEMES)[number];
export const isAppTheme = (v: unknown): v is AppTheme => typeof v === 'string' && (THEMES as readonly string[]).includes(v);

/**
 * For the picker (labels are translated where shown) and the phone's status bar. The swatch shows the theme's
 * primary colour with its secondary as the lower-right half. `dark` / `light` = the status-bar colour in each mode.
 */
export const THEME_INFO: Record<AppTheme, { label: string; band: string; soft: string; dark: string; light: string }> = {
  'racing-green': { label: 'Racing Green', band: '#0a4a2a', soft: '#dc9a62', dark: '#0d1511', light: '#f6f2e8' }, // lacquer and tan leather
  crimson: { label: 'Crimson', band: '#7f0f2b', soft: '#e6b85c', dark: '#210f1a', light: '#f7f1f0' }, // a rose and its gold centre
  'sea-glass': { label: 'Cobalt', band: '#134bc4', soft: '#ff9f4a', dark: '#0e1116', light: '#f2f5f9' }, // blue glass and flame (was Sea Glass; the id stays)
  silver: { label: 'Silver', band: '#c3c9ce', soft: '#e79b32', dark: '#0e1011', light: '#eef0f2' }, // silver set with amber
};
export const themeSwatch = (v: AppTheme) => `linear-gradient(135deg, ${THEME_INFO[v].band} 0 55%, ${THEME_INFO[v].soft} 55% 100%)`;

/**
 * 3.5.0: the tones of category badges (categories without a colour of their own), in list order, per theme, each with
 * its ink (>= 4.5:1). 6.0.0: the first tone is the theme's secondary colour. The quick-action and More tiles use the matching CSS tokens.
 */
export const THEME_TONES: Record<AppTheme, { hex: string; ink: string }[]> = {
  'racing-green': [
    { hex: '#dc9a62', ink: '#2a1405' }, { hex: '#c9a7c0', ink: '#2a1226' }, { hex: '#d2be9a', ink: '#2a1e12' }, { hex: '#aab8bf', ink: '#142026' },
    { hex: '#9db4cf', ink: '#0c1a2c' }, { hex: '#8fb59c', ink: '#06231a' }, { hex: '#b3a9d6', ink: '#1c1430' },
  ],
  crimson: [
    { hex: '#e6b85c', ink: '#2d1c00' }, { hex: '#b9cdb0', ink: '#16220e' }, { hex: '#c9b2d9', ink: '#1c1430' }, { hex: '#f4a6b8', ink: '#2a0610' },
    { hex: '#b3c4d6', ink: '#101a26' }, { hex: '#d8cdbf', ink: '#221e16' }, { hex: '#9cc7c0', ink: '#06302c' },
  ],
  'sea-glass': [
    { hex: '#ffab5e', ink: '#2e1400' }, { hex: '#9db8ef', ink: '#0a1a3d' }, { hex: '#9fd0cb', ink: '#06302c' }, { hex: '#e0b4a8', ink: '#2c140e' },
    { hex: '#c3d4a6', ink: '#16220e' }, { hex: '#c9b6d9', ink: '#1c1430' }, { hex: '#cfc6b8', ink: '#221e16' },
  ],
  silver: [
    { hex: '#f0ae52', ink: '#251200' }, { hex: '#b4c2cc', ink: '#142026' }, { hex: '#d2b4de', ink: '#2b0d38' }, { hex: '#9fd0cb', ink: '#06302c' },
    { hex: '#e0b4a8', ink: '#2c140e' }, { hex: '#b7c9a8', ink: '#16220e' }, { hex: '#d6ccb8', ink: '#221e16' },
  ],
};
const LOOK_KEY = 'sb-look';
/** Before 3.4.0 this device kept the accent; its theme is the best first paint until /auth/me answers. */
const OLD_ACCENT_THEME: Record<string, AppTheme> = { blue: 'silver', mauve: 'racing-green', slate: 'crimson', coffee: 'silver' };
function savedLook(): AppTheme {
  try {
    const v = localStorage.getItem(LOOK_KEY);
    if (isAppTheme(v)) return v;
    if (v && RETIRED_THEMES[v]) return RETIRED_THEMES[v];
    const old = OLD_ACCENT_THEME[localStorage.getItem('sb-accent') ?? ''];
    if (old) return old;
  } catch {
    /* storage blocked: Racing Green */
  }
  return 'racing-green';
}
let look: AppTheme = savedLook();
export const currentLook = () => look;

/** 5.6.0: sent after the theme or light/dark changes (the home-screen widgets repaint). */
export const THEME_EVENT = 'bm-theme';

export function applyTheme(pref: ThemePref = getThemePref()) {
  const info = THEME_INFO[look];
  const light = pref === 'light' || (pref === 'system' && !!media()?.matches);
  document.documentElement.setAttribute('data-theme', light ? 'light' : 'dark');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? info.light : info.dark);
  window.dispatchEvent(new Event(THEME_EVENT));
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
  look = isAppTheme(theme) ? theme : theme === undefined ? savedLook() : ((theme && RETIRED_THEMES[theme]) || 'racing-green');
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
