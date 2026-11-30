/** Light / dark mode, remembered per device. Default: dark (Emerald night). */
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

export function applyTheme(pref: ThemePref = getThemePref()) {
  // Dark Aero (3.3.0) is always dark: the light/dark choice belongs to Racing Green.
  const light = look !== 'dark-aero' && (pref === 'light' || (pref === 'system' && !!media()?.matches));
  document.documentElement.setAttribute('data-theme', light ? 'light' : 'dark');
  const color = look === 'dark-aero' ? '#0a1418' : light ? '#eef2ef' : '#09110d';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
}

export function setThemePref(pref: ThemePref) {
  try {
    localStorage.setItem(KEY, pref);
  } catch {
    /* still applies for this visit */
  }
  applyTheme(pref);
}

/**
 * 2.6.0: accent colour, saved on the account (owner's choice of five). The server is the source of truth;
 * this device keeps a copy only so the splash and sign-in screen open in the right colour before /auth/me answers.
 * The colours themselves are CSS (`:root[data-accent=…]` in styles.css); racing green needs no attribute.
 * 2.8.0 (owner: "Racing Green Tonal"): five muted tonal pairs replace Lime/Sky/Violet/Pink/Lemon; server migration
 * 015 moved saved accents to their nearest pair (lime→green, sky→blue, violet/pink→mauve, lemon→coffee).
 */
export const ACCENTS = ['green', 'blue', 'mauve', 'slate', 'coffee'] as const;
export type Accent = (typeof ACCENTS)[number];
/** Labels for the picker (translated where shown); the swatch shows the pair: deep band colour and soft highlight. */
export const ACCENT_INFO: Record<Accent, { label: string; band: string; soft: string }> = {
  green: { label: 'Racing green', band: '#004225', soft: '#8fb59c' },
  blue: { label: 'Midnight blue', band: '#1c3150', soft: '#9db4cf' },
  mauve: { label: 'Mauve', band: '#4a2c45', soft: '#c9a7c0' },
  slate: { label: 'Slate', band: '#2e3a40', soft: '#aab8bf' },
  coffee: { label: 'Ahwa', band: '#3f2f22', soft: '#d2be9a' },
};
/** The picker's swatch: the deep colour with the soft one as its lower-right half. */
export const accentSwatch = (a: Accent) => `linear-gradient(135deg, ${ACCENT_INFO[a].band} 0 55%, ${ACCENT_INFO[a].soft} 55% 100%)`;
const ACCENT_KEY = 'sb-accent';
export const isAccent = (v: unknown): v is Accent => typeof v === 'string' && (ACCENTS as readonly string[]).includes(v);

export function applyAccent(accent?: string | null) {
  let a: Accent = 'green';
  if (isAccent(accent)) a = accent;
  else if (accent === undefined) {
    try {
      const saved = localStorage.getItem(ACCENT_KEY);
      if (isAccent(saved)) a = saved;
    } catch {
      /* storage blocked: racing green */
    }
  }
  // Dark Aero has its own fixed palette: the account's accent is kept for when Racing Green comes back.
  if (a === 'green' || look === 'dark-aero') document.documentElement.removeAttribute('data-accent');
  else document.documentElement.setAttribute('data-accent', a);
  try {
    localStorage.setItem(ACCENT_KEY, a);
  } catch {
    /* still applies for this visit */
  }
}

/**
 * 3.3.0: the theme, saved on the account like the accent. Racing Green is the default (its colours, accents, light
 * mode, icon and splash are unchanged). Dark Aero is a separate, fixed blue-teal palette with light glass surfaces
 * (`:root[data-look='dark-aero']` in styles.css); accents and light mode don't apply to it.
 */
export const THEMES = ['racing-green', 'dark-aero'] as const;
export type AppTheme = (typeof THEMES)[number];
export const isAppTheme = (v: unknown): v is AppTheme => typeof v === 'string' && (THEMES as readonly string[]).includes(v);
const LOOK_KEY = 'sb-look';
function savedLook(): AppTheme {
  try {
    const v = localStorage.getItem(LOOK_KEY);
    if (isAppTheme(v)) return v;
  } catch {
    /* storage blocked: Racing Green */
  }
  return 'racing-green';
}
let look: AppTheme = savedLook();
export const currentLook = () => look;

/** Applies the theme (undefined = this device's copy) and re-applies light/dark and the accent on top of it. */
export function applyLook(theme?: string | null) {
  look = isAppTheme(theme) ? theme : theme === undefined ? savedLook() : 'racing-green';
  if (look === 'dark-aero') document.documentElement.setAttribute('data-look', 'dark-aero');
  else document.documentElement.removeAttribute('data-look');
  try {
    localStorage.setItem(LOOK_KEY, look);
  } catch {
    /* still applies for this visit */
  }
  applyTheme();
  applyAccent();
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
