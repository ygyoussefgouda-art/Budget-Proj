/**
 * 3.0.0 (owner: "whenever something gets updated, a tab that says what's new, so users don't get lost").
 * Newest first. English text is the key; every line has Egyptian Arabic in i18n-ar.ts. Add an entry with each
 * release that changes something people will notice (keep it to a few plain lines).
 */
export interface Release { version: string; date: string; items: string[] }

export const RELEASES: Release[] = [
  {
    version: '6.2.0',
    date: '2027-01-02',
    items: [
      'With no internet, or while the server restarts, the app opens with your last numbers every time. New expenses wait on your phone and are sent later.',
      'More pages open offline: accounts, planned expenses and “Can I afford it?”.',
      'Starting on the first day of your month no longer adds that month’s income on top of the money you typed.',
    ],
  },
  {
    version: '6.1.11',
    date: '2027-01-02',
    items: [
      'Adding an expense shows what is left as a fine line instead of the small strip of water.',
    ],
  },
  {
    version: '6.1.10',
    date: '2027-01-01',
    items: [
      'Adding an expense has more room: the water is a thin strip, what you often buy is one tap away, and the number pad shows the amount and never covers it.',
      'Nothing you type gets lost: closing a half-written expense asks first, and the month’s summary waits until you are done.',
      'Home shows what you can spend a day in big numbers, and the same goal and the same week now say the same thing on every page.',
    ],
  },
  {
    version: '6.1.9',
    date: '2026-12-31',
    items: [
      'New waves: three depths of water, and each line moves on its own.',
      'The lower half of Reports has no boxes now, and the year table has more room on small phones.',
      'The Planned card is smaller, on the last day of the month Home says “today”, and each person keeps one colour in Friends and in every group.',
    ],
  },
  {
    version: '6.1.8',
    date: '2026-12-30',
    items: [
      'More pages have the new look: a group, a savings goal, importing a statement and the lower half of Home are plain rows now.',
      'Small writing is easier to read, and in Arabic the minus sits in front of its number.',
    ],
  },
  {
    version: '6.1.5',
    date: '2026-12-25',
    items: ['Signing in, resetting your password and adding an expense with no internet have the new look too: plain rows instead of boxes.'],
  },
  {
    version: '6.1.4',
    date: '2026-12-25',
    items: ['The forms that slide up have the new look: the amount is one big number, and everything else is a plain row.'],
  },
  {
    version: '6.1.3',
    date: '2026-12-25',
    items: [
      'Settings has the new look: the themes are jars you tap, and dark or light and the language are right on the first page.',
      'Your days off are glasses now, and Account and security shows how much of your protection is on.',
    ],
  },
  {
    version: '6.1.2',
    date: '2026-12-25',
    items: [
      'Save on payday: turn on "Ask me on payday" in a savings goal, and each payday Masrofy asks whether to put the money in. One tap saves it.',
      'Forgot your password? The page now tells you if no account matches, and where to look for the email.',
    ],
  },
  {
    version: '6.1.0',
    date: '2026-12-24',
    items: [
      'The pages under More have the new look: your accounts as tanks, each filled by its share of your money.',
      'Savings goals stand side by side as tall jars. Tap one to put money in or take some out.',
      'Loans shows what you owe and what is owed to you as two tanks, and how much of it is paid back.',
      'Planned shows what will be left of your month after each expense you planned.',
      'The Wishlist is now "Can I afford it?": type a price and see at once if this month can take it. What you had saved is still there.',
      'Friends are faces now, with what is between you under each. Groups show who owes whom at a glance.',
      'Reports opens with a river: what came in, splitting into where it went.',
      'The website icon has the new colours too.',
      'Payment alerts are gone from the Android app: Google was blocking new downloads because of them. You can still type an expense or import a bank statement.',
    ],
  },
  {
    version: '6.0.0',
    date: '2026-12-24',
    items: [
      'Expenses starts with the last seven days as glasses, filled by what you spent. Tap one to see only that day.',
      'Search and filters are now behind the icons at the top of Expenses.',
      'Every category in Budget is now a tank of water: it drops as you spend, and an empty one says how much you went over.',
      'More fits on one screen: your accounts and savings as two tanks, and everything else a tap away.',
      'The sign-in screen has the water too. It rises as you type.',
      'It all moves: water pours into the glasses, tanks drain to what is left, and a tank opens into its own page.',
      'New colours for every theme, each with a main colour and a second one: green with tan leather, crimson with gold, cobalt with flame orange.',
      'New theme: Silver, with amber. Saffron and Denim are gone. If you used Denim you are on Silver now, and if you used Saffron, on Racing Green.',
      'The app icon has the new colours too. Update the Android app to get it.',
    ],
  },
  {
    version: '5.7.1',
    date: '2026-12-24',
    items: [
      'The big number on Home is now all your money: everything in your accounts, added up. What is left of your budget is on the line under it.',
      'Everyone now keeps their money in accounts. If you have none yet, Masrofy asks what you have today in the bank, in cash and in your phone wallet.',
      'Every new expense and income now belongs to an account, so the total stays right.',
      'From next month, your monthly income goes into your bank account, or your first account. Change it in Budget.',
    ],
  },
  {
    version: '5.7.0',
    date: '2026-12-24',
    items: [
      'The water on Home and in Add expense now moves, slowly.',
      'Save an expense and it drops into the water: the level goes down and the digits roll to what is left.',
      'Savings goals are now small tanks of water that rise as you save.',
      'Tap an expense and it opens from its own row, then folds back into it.',
      'The save button shows a check when your expense is saved.',
      'All of it stays still if your phone is set to reduce motion.',
    ],
  },
  {
    version: '5.6.2',
    date: '2026-12-24',
    items: [
      'A new look for Home: your budget is now water. It is full when your income comes in and falls as you spend, and a mark shows where an even pace would be today.',
      'Add an expense and see where the water will stand before you save it.',
      'Expenses are easier to scan: each day stands in the margin, with its total beside it.',
    ],
  },
  {
    version: '5.6.1',
    date: '2026-12-14',
    items: [
      'Adding an expense now starts in "Type it", and shows what it understood as you type, with a button to clear it.',
    ],
  },
  {
    version: '5.6.0',
    date: '2026-12-13',
    items: [
      'Type an expense the way you would say it, like "250 coffee yesterday", and Masrofy fills in the amount, what for, the day and the category.',
      'New app update: add an expense from anywhere with an "Add expense" tile in Quick Settings, or a button that stays in your notifications. Settings, Reminders.',
      'Home-screen widgets now wear your theme, in light and dark.',
      'Racing Green gets a fresh aqua mint second colour, in the app and on its icon.',
    ],
  },
  {
    version: '5.5.5',
    date: '2026-12-13',
    items: [
      'Fixes: updates now switch in only while the app is in the background, so you never see a reload, and "On track" no longer turns into "Spending fast" after your first expense on the 1st.',
    ],
  },
  {
    version: '5.5.4',
    date: '2026-12-13',
    items: [
      'The white tick on the Home bar now says "Today", and the line under it tells you if you are on track or spending fast for this point in the month.',
      'Updates now arrive quietly in the background, with no "new version" message.',
    ],
  },
  {
    version: '5.5.3',
    date: '2026-12-13',
    items: [
      'When you go over budget, the Home band shows it clearly on every theme: deep red on Denim, lemon on Crimson, coral on Racing Green and Cobalt, and a deep-red "Over budget" label on Saffron.',
    ],
  },
  {
    version: '5.5.2',
    date: '2026-12-12',
    items: [
      'Export on the Expenses page now shows only when there are expenses to export, instead of a faint button you could not use.',
    ],
  },
  {
    version: '5.5.1',
    date: '2026-12-12',
    items: [
      'Easier to see: the grey bars in Reports (Spending vs savings, Spending by weekday) and the past days of the Home week chart are stronger, in light and dark.',
      'The small text on the Home band is clearer on Racing Green and Denim, and the tick on the theme you picked shows on both halves of its circle.',
    ],
  },
  {
    version: '5.5.0',
    date: '2026-12-11',
    items: [
      'Every theme has a second colour of its own: steel for Racing Green, thread red for Saffron, rose leaf for Crimson, indigo for Denim and copper-gold for Cobalt.',
      'The second colour draws the lines on the Home band, the quick-action icons, the progress bar and the past days of the week chart. The lines are a little thicker, so they show.',
      'The app icons have the same lines in the second colour (needs the app update).',
    ],
  },
  {
    version: '5.4.0',
    date: '2026-12-11',
    items: [
      'New theme, Saffron: a deep saffron band with golden lines and golden buttons. If you used Aubergine Ink, you are on Saffron now.',
      'The Expense, Income, Save and Pay back buttons on Home no longer have a square around their icons.',
      'The app icon for Saffron is a golden wallet on saffron (needs the app update).',
    ],
  },
  {
    version: '5.3.1',
    date: '2026-12-11',
    items: ["The quick-action and More icons have a thin edge in your theme's colour, on every theme."],
  },
  {
    version: '5.3.0',
    date: '2026-12-11',
    items: [
      "Every theme's Home band now has fine tide lines in its own colour, like Cobalt.",
      'New theme, Crimson: deep red roses with rose-pink highlights. If you used the grey theme, you are on Crimson now.',
      'New app update: the Crimson app icon is a rose-pink wallet on crimson.',
    ],
  },
  {
    version: '5.2.0',
    date: '2026-12-10',
    items: [
      'Cobalt is now deep cobalt ink with a copper sheen, and fine copper tide lines across its band.',
      'New app update: the Cobalt app icon is a copper wallet on cobalt ink to match.',
    ],
  },
  {
    version: '5.1.0',
    date: '2026-12-09',
    items: ['New app update: the Denim and Cobalt app icons match their new colours.'],
  },
  {
    version: '5.0.8',
    date: '2026-12-09',
    items: ['Sea Glass is now Cobalt: a pure cobalt band with cadmium-yellow buttons and highlights.'],
  },
  {
    version: '5.0.7',
    date: '2026-12-09',
    items: [
      'Denim is now black denim with a khaki band, so it no longer looks like Sea Glass.',
      'The Espresso theme is gone. If you used it, you are now on Denim.',
      'In Arabic, the minus and plus signs now sit right next to the amount.',
      'Small phones: expense names, your name in Settings and theme names are no longer cut off.',
      'Smaller fixes: a clearer savings chart label, a solid bottom bar and a bigger "Mark as read" button.',
    ],
  },
  {
    version: '5.0.6',
    date: '2026-12-09',
    items: ['Sea Glass is now cobalt blue: clear blue panes, a bright cobalt band and an aqua highlight.'],
  },
  {
    version: '5.0.5',
    date: '2026-12-09',
    items: [
      'Dark or light now follows your phone unless you pick one in Settings.',
      'New icons for Expense, Income and Pay back.',
    ],
  },
  {
    version: '5.0.4',
    date: '2026-12-08',
    items: ['Savings have a new coins icon, on the Save button, your goals and everywhere else they show up.'],
  },
  {
    version: '5.0.3',
    date: '2026-12-07',
    items: ["\"Days you go out\" is now \"Your days off\": tap the days you don't go to work or uni. Days you already picked stay as they were."],
  },
  {
    version: '5.0.2',
    date: '2026-12-07',
    items: [
      "Mark your days off, like the days you don't go to work or uni, and your daily amount is spread over the other days only. Settings, Your month.",
    ],
  },
  {
    version: '5.0.1',
    date: '2026-12-07',
    items: [
      'A new first-run setup: four short screens (payday, income, an optional PIN, your first expense), with your daily amount worked out live as you type your income.',
    ],
  },
  {
    version: '5.0.0',
    date: '2026-12-07',
    items: [
      'Import a bank statement: pick a CSV or Excel file from your bank, check every row, and add them all at once. The same file never adds anything twice, and a whole import can be undone.',
      'Masrofy remembers the category you pick for a shop and suggests it next time.',
    ],
  },
  {
    version: '4.2.1',
    date: '2026-12-07',
    items: [
      "Sea Glass is now frosted glass: cards, lists and buttons look like sea glass worn soft, easier to read over the sea light.",
      "Aubergine Ink is easier on the eyes: a dim aubergine instead of black, softer text and colours, and calmer changes in Reports.",
    ],
  },
  {
    version: '4.2.0',
    date: '2026-12-07',
    items: [
      "Home is calmer: how much you can spend each day sits in the band, a small mark shows how far into the month you are, and your accounts are listed under the quick actions.",
      "Expenses shows one clear total, and a short hint when something looks like it repeats every month.",
      "Budget shows where your income goes in one bar: category budgets, savings and loans, and what is not planned yet.",
      "Savings shows how much you saved each month this year. More has tiles for your accounts and savings.",
      "Sea Glass is now clear glass everywhere: cards, lists and buttons are see-through panes over soft sea light.",
    ],
  },
  {
    version: '4.1.5',
    date: '2026-12-07',
    items: [
      "A savings goal can have a \"Reach it by\" date. Masrofy works out how much to put in each month and tells you when you are on track.",
      "Masrofy spots expenses you pay about once a month and offers to make them recurring.",
      "New in More: Wishlist. Add something you want and see if this month’s budget can take it, or how long saving for it would take.",
    ],
  },
  {
    version: '4.1.4',
    date: '2026-12-06',
    items: [
      'Select several expenses at once: hold a finger on one (or tap Select), then move them to another category or delete them together.',
      'When a month ends with money left, the wrap-up offers to put it into a savings goal with one tap.',
      'Amounts have their own number pad on phones, with big keys and the maths keys in the same grid. The save button shows the amount.',
      'The "Spending vs savings" chart is easier to read: guide lines with amounts, this month in bold, and your best saving marked.',
      'Category colours now come from your theme, with a preview of how the category will look.',
      "Empty expense lists show a small drawing in your theme's style.",
    ],
  },
  {
    version: '4.1.3',
    date: '2026-12-06',
    items: ['The theme now called Crimson got a stone look: warm greys, a speckled Home band, square corners and one orange accent, in dark and light.'],
  },
  {
    version: '4.1.2',
    date: '2026-12-06',
    items: ['Smoother everywhere: switches slide, months slide in, big numbers glide to their new value, and sections fold open gently. Theme and language changes fade instead of snapping.'],
  },
  {
    version: '4.1.1',
    date: '2026-12-06',
    items: ["Every theme's Home band now has its own gradient: two colours from the theme's story, with a soft light at the top."],
  },
  {
    version: '4.1.0',
    date: '2026-12-06',
    items: [
      'A calmer More tab: everything in three short groups, with your balances and counts at a glance.',
      'Settings and Groups are tidier, and empty pages show one clear message instead of several.',
    ],
  },
  {
    version: '4.0.0',
    date: '2026-12-06',
    items: [
      'Accounts: add your cash, bank account or phone wallet in More → Accounts and see how much is in each one.',
      'Pick the account when you add an expense or income; Home shows all your money in one line.',
      'Move money between accounts, and fix a balance in one tap when it does not match your bank.',
      'Your year in review: tap through how your year went from Reports. In January it opens by itself.',
    ],
  },
  {
    version: '3.12.0',
    date: '2026-12-04',
    items: [
      'Smoother everywhere: pages glide in, charts draw themselves, and sheets slide away when you close them.',
      'A new expense slides into the list with a soft glow; a deleted one folds away.',
    ],
  },
  {
    version: '3.11.1',
    date: '2026-12-04',
    items: ['The bottom bar is smoother: the highlight now glides to the tab you tap.'],
  },
  {
    version: '3.11.0',
    date: '2026-12-04',
    items: [
      'Plan an expense for a later day: tap + and choose Plan. On that day Masrofy asks how much you really spent.',
      'See and change what you planned in More → Planned.',
      'In the Android app it can go in your phone calendar too, and you get a note that morning.',
    ],
  },
  {
    version: '3.10.5',
    date: '2026-12-03',
    items: [
      'Add a profile picture: tap your circle in Settings. Your friends and the people in your groups see it.',
      'Each theme now has its own shapes and style, and Racing Green has a polished new finish.',
      'Small fixes: lists you pick from show their arrow again, and the + − × ÷ keys are easier to tell apart.',
    ],
  },
  {
    version: '3.10.3',
    date: '2026-12-03',
    items: ['Sea Glass: the bottom bar is now frosted glass, with your list softly blurred behind it.'],
  },
  {
    version: '3.10.2',
    date: '2026-12-03',
    items: ['Sea Glass looks a little frosted now.'],
  },
  {
    version: '3.10.1',
    date: '2026-12-02',
    items: [
      'A bill paid in full, like rent, no longer shows as an alert. Only going over a budget, or getting close to it, does.',
      'Add expense starts on the category you use most often.',
    ],
  },
  {
    version: '3.10.0',
    date: '2026-12-02',
    items: ['The app starts a little faster: pages you open less often load the first time you open them.'],
  },
  {
    version: '3.9.11',
    date: '2026-12-02',
    items: ['New theme: Aubergine Ink, nearly black with a deep purple. It replaces Velvet; if you used Velvet, you are on Aubergine Ink now.'],
  },
  {
    version: '3.9.10',
    date: '2026-12-02',
    items: [
      'New theme: Denim, faded indigo with stitched cards. It replaces Midnight Ink; if you used Midnight Ink, you are on Denim now.',
      'New theme: Sea Glass, deep teal with a frosted mint highlight.',
      'The loading screen takes your theme’s colours.',
    ],
  },
  {
    version: '3.6.9',
    date: '2026-12-01',
    items: [
      'A category without a budget no longer counts as over budget: it shows what you spent and offers to set one.',
      'Home is shorter: what you spent, saved and repaid sits under the big number, and the details fold away.',
      'Reports has clearer colours in the ring, and Budget explains its words the first time you open it.',
      'The theme now called Crimson is smooth now, without the brushed lines.',
      'Dark Aero and Frutiger Aero are gone. If you used one, the app is back on Racing Green.',
    ],
  },
  {
    version: '3.6.0',
    date: '2026-12-01',
    items: ['Settings are now a short menu: open an area to change what is in it.'],
  },
  {
    version: '3.5.0',
    date: '2026-11-30',
    items: [
      'In the Android app, the app icon on your home screen changes with your theme.',
    ],
  },
  {
    version: '3.4.0',
    date: '2026-11-30',
    items: [
      'Accent colours are now full themes, each with its own colours and surfaces: Midnight Ink, Velvet, Espresso and the theme now called Crimson.',
      'Each one has a light and a dark version. Pick yours in Settings → Theme.',
      'If you used an accent colour, its theme is already on.',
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
