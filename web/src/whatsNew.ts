/**
 * 3.0.0 (owner: "whenever something gets updated, a tab that says what's new, so users don't get lost").
 * Newest first. English text is the key; every line has Egyptian Arabic in i18n-ar.ts. Add an entry with each
 * release that changes something people will notice (keep it to a few plain lines).
 */
export interface Release { version: string; date: string; items: string[] }

export const RELEASES: Release[] = [
  {
    version: '3.6.0',
    date: '2026-12-01',
    items: ['Settings are now a short menu: open an area to change what is in it.'],
  },
  {
    version: '3.5.1',
    date: '2026-12-01',
    items: ['Polish for the Aero themes: round calculator keys, text boxes that look like boxes, cleaner lists and savings totals.'],
  },
  {
    version: '3.5.0',
    date: '2026-11-30',
    items: [
      'Dark Aero has new glass: a space backdrop you can see through clear black glass with neon-cyan frames.',
      'Frutiger Aero is its own theme now: blue sky, white glass and glossy buttons. Find it in Settings → Theme.',
      'Icons match your theme: glossy gel buttons in the Aero themes, the theme’s own colours in the others.',
      'In the Android app, the app icon on your home screen changes with your theme.',
    ],
  },
  {
    version: '3.4.1',
    date: '2026-11-30',
    items: [
      'Dark Aero has a new look: black glass with neon-cyan edges and glossy buttons.',
      'Dark Aero now has a light version in the Frutiger Aero style: blue sky, white glass and glossy blue buttons.',
    ],
  },
  {
    version: '3.4.0',
    date: '2026-11-30',
    items: [
      'Accent colours are now full themes, each with its own colours and surfaces: Midnight Ink, Velvet, Graphite and Espresso.',
      'Each one has a light and a dark version. Pick yours in Settings → Theme.',
      'If you used an accent colour, its theme is already on.',
    ],
  },
  {
    version: '3.3.0',
    date: '2026-11-30',
    items: [
      'A new theme, Dark Aero: deep blue-teal with light glass cards. Pick it in Settings → Theme.',
      'Racing Green stays the default, with its accent colours and light mode.',
    ],
  },
  {
    version: '3.2.0',
    date: '2026-11-30',
    items: [
      'Repeating bills in groups: set up rent, internet or a weekly cleaner once, every month or every week.',
      'When a bill is due, the group asks: Add it (you can change the amount) or Skip it. Nothing is added by itself.',
      'Whoever pays the bill gets a reminder when it’s due.',
    ],
  },
  {
    version: '3.1.0',
    date: '2026-11-30',
    items: [
      'Home-screen widgets (Android app): Quick add, Left today, and This month with a ring for how much of the month is used.',
      'Long-press your home screen, tap Widgets, and find Masrofy.',
      'Widgets never show amounts while App lock is on. To hide them anyway, use Settings → App lock.',
    ],
  },
  {
    version: '3.0.0',
    date: '2026-11-29',
    items: [
      'Groups: share costs with friends (a flat, a trip). Everyone sees who owes whom, and you settle up in a few taps.',
      'Only your share counts in your budget: Masrofy asks before adding it.',
      'Friends: add friends by username, keep loans you both see, and ask a friend for a loan.',
      'Send the transfer screenshot straight from InstaPay with Share → Masrofy (needs the new Android app).',
      'Smart forecast: Home tells you where the month is heading, and which categories move it most.',
      'Budget shows when a category is on pace to go over, and Reports has a new Patterns card.',
      'A weekly forecast note on Android when the month starts to look short (Settings → Reminders).',
    ],
  },
  {
    version: '2.8.0',
    date: '2026-11-29',
    items: ['A new look: Racing Green, with five calm accent colours to choose from in Settings.', 'New app icon.'],
  },
  {
    version: '2.7.0',
    date: '2026-11-28',
    items: [
      'Saving an expense shows it with Undo, and Home counts to the new amount.',
      'A small moment when a savings goal is reached or a loan is paid back.',
      'A short summary when a new budget month starts.',
    ],
  },
];

/** "3.0.0" > "2.8.1": compares dotted versions. */
export function newer(a: string, b: string): boolean {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  }
  return false;
}

/** Releases newer than the one last seen on this phone (pure, unit-tested). */
export const unseen = (lastSeen: string, current: string) => RELEASES.filter((r) => newer(r.version, lastSeen) && !newer(r.version, current));
