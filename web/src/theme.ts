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
 * Themes, saved on the account. Racing Green is the default (its colours, light mode, icon and splash never change).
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
export const THEMES = ['racing-green', 'saffron', 'crimson', 'denim', 'sea-glass'] as const;
/** Removed themes and their replacement, for this device's saved copy before /auth/me answers. */
const RETIRED_THEMES: Record<string, AppTheme> = {
  'midnight-ink': 'denim', velvet: 'saffron', aubergine: 'saffron', 'dark-aero': 'racing-green', 'frutiger-aero': 'racing-green', espresso: 'denim',
};
export type AppTheme = (typeof THEMES)[number];
export const isAppTheme = (v: unknown): v is AppTheme => typeof v === 'string' && (THEMES as readonly string[]).includes(v);

/**
 * For the picker (labels are translated where shown) and the phone's status bar. The swatch shows the theme's deep
 * colour with its highlight as the lower-right half. `dark` / `light` = the status-bar colour in each mode.
 */
export const THEME_INFO: Record<AppTheme, { label: string; band: string; soft: string; dark: string; light: string }> = {
  'racing-green': { label: 'Racing Green', band: '#004225', soft: '#8fb59c', dark: '#09110d', light: '#eef2ef' },
  saffron: { label: 'Saffron', band: '#7f4405', soft: '#ffcf5c', dark: '#120b04', light: '#faf5ec' }, // 5.4.0 the spice
  crimson: { label: 'Crimson', band: '#7a0f24', soft: '#f4a6b8', dark: '#12070a', light: '#f9f2f3' }, // 5.2.2 deep-red roses
  denim: { label: 'Denim', band: '#11141a', soft: '#c4ad7f', dark: '#090b0f', light: '#f1f0ec' }, // 5.0.7 khaki band on black denim
  'sea-glass': { label: 'Cobalt', band: '#062a7a', soft: '#e3a07a', dark: '#05091a', light: '#f3f5fb' }, // 5.1.1 ink with a copper sheen (was Sea Glass; the id stays)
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
  saffron: [
    // 5.4.0 the spice: saffron gold first, then warm and cool garden tones
    { hex: '#ffcf5c', ink: '#2a1a00' }, { hex: '#b9d49a', ink: '#16220e' }, { hex: '#c9b8e8', ink: '#1c1430' }, { hex: '#e8c49a', ink: '#2a1a0a' },
    { hex: '#a9c8e0', ink: '#0f1a26' }, { hex: '#f2b8a8', ink: '#2a1008' }, { hex: '#e6d2b0', ink: '#241a08' },
  ],

  crimson: [
    // 5.2.2 roses: rose pink first, a leaf green, then soft garden tones
    { hex: '#f4a6b8', ink: '#2a0610' }, { hex: '#b9cdb0', ink: '#16220e' }, { hex: '#c9b2d9', ink: '#1c1430' }, { hex: '#e3c6a8', ink: '#2a1a0a' },
    { hex: '#b3c4d6', ink: '#101a26' }, { hex: '#e8a890', ink: '#2a1006' }, { hex: '#e6c3c9', ink: '#2a1018' },
  ],
  denim: [
    { hex: '#e6d3ad', ink: '#2a1f08' }, { hex: '#8fa8d6', ink: '#0a1630' }, { hex: '#c9a98f', ink: '#2a160a' }, { hex: '#a9c4cf', ink: '#0e2028' },
    { hex: '#c7b8d9', ink: '#1c1430' }, { hex: '#b7c9a8', ink: '#16220e' }, { hex: '#d9b3a8', ink: '#2c140e' },
  ],
  'sea-glass': [
    { hex: '#eeb08c', ink: '#2a1206' }, { hex: '#9db8ef', ink: '#0a1a3d' }, { hex: '#a9bfe0', ink: '#0c1a30' }, { hex: '#e0b4a8', ink: '#2c140e' },
    // the seventh is a warm grey (5.1.1: first tone copper, second cobalt)
    { hex: '#c3d4a6', ink: '#16220e' }, { hex: '#c9b6d9', ink: '#1c1430' }, { hex: '#cfc6b8', ink: '#221e16' },
  ],
};
const LOOK_KEY = 'sb-look';
/** Before 3.4.0 this device kept the accent; its theme is the best first paint until /auth/me answers. */
const OLD_ACCENT_THEME: Record<string, AppTheme> = { blue: 'denim', mauve: 'saffron', slate: 'crimson', coffee: 'denim' };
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
