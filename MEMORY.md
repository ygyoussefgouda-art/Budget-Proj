# MEMORY.md: project decisions and facts

Long-lived facts for Claude sessions. Add an entry whenever a decision is made or a gotcha is found.
Format: `YYYY-MM-DD: decision/fact. Why. (How to apply.)` Newest at the bottom of each section.

## Product
- 2026-11-21: Budget me is a **personal app** for the owner and a few invited people. Not on Google Play, ever (for now). Why: personal use. (No store assets, no Play policies, no public privacy policy needed.)
- 2026-11-21: Languages: English + Egyptian Arabic, RTL supported. Default theme dark (changed 2026-12-09, 5.0.5: dark/light defaults to System, owner's call; E2E pins `colorScheme: 'dark'`). Default currency label EGP.
- 2026-11-22: **Renamed to Masrofy (مصروفي), 1.3.0, owner's choice.** Logo: "Masrof" + spruce "y" (Arabic "مصروف" + "ي"), `components/Brand.tsx`; slogan unchanged ("Your money, planned."). The name is translated via `t(APP_NAME)`. Technical ids stay "budget-me" / `com.budgetme.app` / `BudgetMeApp` / CSRF value `budget-me`: renaming them would break the deployed VPS (Docker project, volumes, paths) and installed apps. Domain: masrofy.online.
- 2026-11-22: **Email from our own server.** docker-compose `mail` service = Postfix (`boky/postfix:v5.2.1`, a widely used image; reason: the owner wants a mailer daemon on the VPS sending from no-reply@masrofy.online, no third-party account). Send-only, no published port, DKIM keys in the `mailkeys` volume (`DKIM_BACKEND=opendkim` set explicitly). The app talks to it plainly on the private network (`SMTP_REQUIRE_TLS=false`), which `mail.ts` honours only for local hosts (bare service name, localhost); any other SMTP server always needs TLS. `SMTP_HOST=off` turns email off. Deliverability needs port 25 open, PTR, SPF/DKIM/DMARC (DEPLOY.md "Email"). "Forgot password?" accepts the username or email; the code goes to the email on the account.
- 2026-11-21: Budget maths mirror the original `Student_Budget.xlsx` workbook (`web/src/domain/calc.ts`). Don't change formulas without the owner.
- 2026-11-21: Biometrics: the owner removed a browser (WebAuthn) fingerprint unlock earlier, then chose **fingerprint unlock of the app lock in the Android app only** (native BiometricPrompt, HANDOFF Phase 5, PIN as fallback). Why: bank-app feel, reliable on Android. (No WebAuthn/passkeys in the browser; never for sign-in; only offered when a PIN is set.)
- 2026-11-22: **(Replaced on 2026-11-23 by the "Option E" look and mark 11 below.)** **Colours: theme "Midnight spruce"** (owner's pick from Space Indigo #17183B, Dark Spruce #254D32, Golden Earth #A27035). Dark: page #0B0C1F, cards #17183B, buttons #2F6B45 with white text, text-spruce #6FBF8A (`--accent-text`: positive amounts, links, active tab, tints), golden earth #D29A5C for money in / rings, soft red #E07A6F for spending, #B23A3A filled danger. Light: page #F5F5F7, indigo #17183B buttons with white text, spruce #254D32 for money in, #B23A3A spending, indigo text. `--accent` = solid fills only; anything that is text or a tint uses `--accent-text` (`COLORS.accent` points to it). Avoid burgundy + gold (Banque Misr look). Icon: spruce square, off-white bars, tallest bar golden earth, on indigo. Also in `theme.ts`, manifest, PNG icons, Android launcher icons, splash, fallback page.
- 2026-11-22: **MK1 = version 1.0.0**: the owner ended the alpha. The app shows the mark `MK1` under the logo and "Budget me MK1 · Version 1.0.0" in the Settings footer under "Developed by Youssef Gouda" (`web/src/version.ts`: `APP_VERSION`, `MARK`, `DEVELOPER`). No "alpha" anywhere in the app. Next releases: patch/minor numbers as usual; a new mark (MK2) only when the owner says so.
- 2026-11-22: **Express 5** (from Dependabot's 4→5 bump; Express 4 is in maintenance only). The one breaking spot was the page fallback: Express 5 rejects a bare `'*'` route, so it is `app.get('/{*rest}')` (also matches `/`). Other v5 changes checked: `req.body` is undefined without a matching body (all routes Zod-parse it, receipts check `Buffer.isBuffer`), the query parser is "simple" (no nested `a[b]`), and rejected async handlers reach the error handler. New routes: use `/{*name}` or `/*name` wildcards, never `*` or `(.*)`.
- 2026-11-22: **Dependabot batch** (all six PRs done by hand on main, tested together):
  - **express-rate-limit 8**: v8 logs `ERR_ERL_KEY_GEN_IPV6` at startup for a custom key that reads `req.ip`. Since 1.1.0, `ipKey` calls the library's `ipKeyGenerator(ip, 56)`: same /56 IPv6 grouping, and `::ffff:` IPv4 stays per-address (`server/test/ipKey.test.ts`). Watch the E2E server output for such warnings: unit tests don't show them.
  - **TypeScript 7** (native compiler) in server + web: no code change. Checked that it still reports type errors and that the compiled server runs.
  - **React 19** (react, react-dom and both @types together; Dependabot bumped only react-dom, which can't install). One fix: `useRef` objects are typed `RefObject<T | null>` (see `Overlays.tsx`). The bundle grew from about 154 to 177 kB gzipped.
  - **Node 26** (current LTS) in the Docker image *and* in CI test runs, so tests run on the production Node. CI now also starts the built image with Postgres, hardened like production, and checks `/api/health`, the page and a 401. Local dev stays on portable Node 22 (`engines` is `>=20`).
  - **actions/upload-artifact v7**; the Android workflow's checkout/setup-node are on v7 too (same as ci.yml).
- 2026-11-22: **Design skills installed (owner's request)**, project-local in `.claude/skills/` (gitignored, so this PC only): `ui-ux-pro-max` from nextlevelbuilder/ui-ux-pro-max-skill v2.15.0 (MIT; tests left out; `${CLAUDE_PLUGIN_ROOT}` paths changed to `.claude/skills/ui-ux-pro-max`) and `impeccable` from pbakaus/impeccable v4.10.0 (Apache-2.0, `.claude/skills/impeccable` only). Both were read before install: no network calls in UI UX Pro Max's scripts. Impeccable's launcher downloads a checksum-verified `impeccable.exe` engine on first use, so ask the owner first (see CLAUDE.md). Python isn't installed, so UI UX Pro Max's search tool won't run yet.
- 2026-11-22: **Co-author: Mohamed Gouda (`mg-gouda`)**. Invited to the repo with write access, and credited on every commit from now on with `Co-authored-by: Mohamed Gouda <227429699+mg-gouda@users.noreply.github.com>` (GitHub's no-reply address, so GitHub links the account without exposing an email). Earlier commits were not rewritten (that would need a force-push).
- 2026-11-22: **No invite code (owner's request)**. Sign-up needs no invite code any more: removed from the server (`SIGNUP_INVITE_CODE`, `/admin/settings`, `/auth/config.inviteRequired`), the sign-up form and the Admin page; migration `011` deletes a saved code. An old app that still sends `inviteCode` is ignored (Zod strips it). The only gate left is sign-ups open/closed (`ALLOW_SIGNUP` / Admin page). Why: the owner didn't want users asked for a code. Don't re-add it without asking.
- 2026-11-22: **App only (1.2.1, owner's choice: "I just want an app")**. `APP_ONLY=true` (the docker-compose default) lets only the Android app in: it appends `BudgetMeApp` to its user agent (`mobile/capacitor.config.ts`); browsers get `web/public/get-app.html` and the API answers 403 `app_only`. Open to all: `/api/health`, `/api/version`, `/api/app/android/*`, `/download/android`, the page's own files. It's a convenience, not security (user agents can be faked); every other protection is unchanged. Chosen over packing the screens into the APK (that would mean a new APK per screen change and reworking cookies and the CSRF/Origin check). Local dev and E2E run with it off; set `APP_ONLY=false` to use a browser.
- 2026-11-22: **1.2.0 quality-of-life batch (owner asked for all of it)**. Decisions:
  - **Rollover** (`users.rollover`, off by default; owner approved the maths change): a category's budget = its plan + what carried in. What's left unspent carries on; going over never carries a negative. Looks back 12 months (`server/src/rollover.ts`). Carried money is NOT counted in "Planned total" / "Unallocated income" (it was budgeted from an earlier month's income).
  - **Merge repeats** (`users.merge_repeats`, off by default): a new expense goes into the very last one added if it was within 5 minutes, with the same category, date and description. Never for splits, other currencies, offline syncs (`clientId`) or when a receipt is coming (`noMerge`). The response carries `merged: true`.
  - **Undo** now also covers a whole goal (with its entries) and a whole person in Loans (trash kinds `goal`, `loan_person`). The "Are you sure?" for those is gone.
  - **Category icon/colour**: fixed lists in `validation.ts` (`CATEGORY_ICONS`/`CATEGORY_COLORS`) and `components/CategoryIcon.tsx`; keep them the same. Backups carry them; unknown values in a backup are dropped, not refused.
  - **Amount maths** lives in `parseMoney` (all amount fields): integer minor units, × ÷ by plain numbers, rounded once.
  - **Money notifications** (Android): every 2 weeks (day 14 and 28 of the budget month, 19:00) and a month-end summary (last day, 20:00). Rescheduled with fresh numbers on every open. **No amounts when App lock is on** (notifications and the widget show on the lock/home screen).
  - **Widget**: `BudgetWidget.java` + `updateWidget` plugin method; the text comes from the web app (`web/src/widget.ts`), cleared on sign-out (`clearKit`).
  - Settings switches for account options flip at once and flip back on failure (`SettingSwitch`); owner wants sliding switches with space between them, not tick boxes.
  - Language switch order: **English · عربي · System** (owner's choice). No MK1 badge in the Home header (owner's choice; it stays in Settings and on sign-in).
- 2026-11-22: **Loading screen (1.1.0, owner's picks)**: page background (not a colour block), 80px logo, "Budget me", tagline "Your money, planned" (فلوسك، بخطة), three hopping dots (green/white/gold in dark; spruce/indigo/golden earth in light). Owner rejected a spinning ring and Windows-style spinners. `components/Splash.tsx`; the same markup sits in `web/index.html` so there's no blank screen before the app's code loads (class names only: the CSP blocks inline `style=` there). `SplashExit` fades it out over Home (`pointer-events: none`, removed after 0.5 s). Signing in always opens Home (`nav('/')` in `Login.signedIn`). The Android native splash is the dark page colour.
- 2026-11-22: **Tutorial must cover every feature** (owner asked for it). When you add a user-facing feature, add a tip (or step) in `web/src/components/Tutorial.tsx` with its Arabic, and update the step list in `e2e/tests/auth.spec.ts`. Playwright `getByText('…')` is a case-insensitive substring match: use `{ exact: true }` for step titles.
- 2026-11-21: (history) Alpha versions: one patch number per phase (0.5.2…0.6.6). A short plain summary for the owner after every phase.

## 2.0.0 "fintech" update (owner's 10 answers, 2026-11-23)
- **Where it came from:** four Figma community kits: Financy, Fintech Update 1.0, Coinpay, and the dark "Financial Mobile iOS App". Their pages are only readable in a real browser (automated fetches get 403).
- **Owner's answers:**
  1. Dark first, plus pastel accents (sky, lavender, mint, sand, coral, pink; tokens `--sky`… in styles.css, dark ink on them).
  2. Home balance in a full-width **Lime band** (Coinpay-style).
  3. **Quick actions:** Expense, Income, Save, Pay back. They replace the floating button.
  4. **Bottom bar:** Home · Expenses · centre **+** (quick add from any tab, via `/?add=expense`) · Budget · **More**. More (`/more`) holds Savings, Loans, Reports, Settings (and Admin), and its tab stays highlighted on those pages. The E2E helper `tab()` opens Savings/Loans through More.
  5. **Pastel icon circles** for categories with no colour of their own (`pastelFor(name)` in `CategoryIcon.tsx`). A user-picked colour still wins.
  6. **Pastel goal cards:** a sideways strip on Home, and goal rows on the Savings tab.
  7. **Ring chart** ("Where it went") with the total in the middle, then a ranked list.
  8. **Simple line illustrations** (`components/Illustration.tsx`: wallet, receipt, goal) for the first step and every empty list.
  9. **Greeting** "Good morning, {name}" under the month switcher; the logo stays in the header.
  10. **Extras** (owner had no preference; picked here): an "Upcoming payments" card on Home (next 3 recurring) and pill-shaped Deposit/Withdraw buttons.
- **No glow anywhere** (owner): no coloured shadows or halos. Focus shows as a plain solid outline. Neutral drop shadows under menus, toasts and the tutorial stay.
- **Version:** 2.0.0, Android versionCode 6.
## 2026 redesign: owner's "Option E" look (2026-11-23)
- **Where it came from:**
  - The owner chose Option E from the "Masrofy Branding Options" canvas (claude.ai artifact `NKrajw1ozYckw33Dci3vkW`, page "Round 2": "use everything here BUT the logo").
  - It replaces "Midnight spruce" and the short-lived green "flat ledger" palette. The layout from that round stays; its Figma file (https://www.figma.com/design/Jvrii6gRHwPef7riyiDffY) shows the layout in the older green palette.
- **Palette** (`web/src/styles.css`): Night `#0b0f0d` page, Carbon `#171d1a` cards, `#232b27` card2, Lime `#b8f25c` brand, Fog `#8fa39a` muted text.
  - **Dark (default):** lime buttons with night text; lime is the brand text colour.
  - **Light:** page `#edf0ee`, white cards. Night buttons with lime labels. Brand text is `#3e6a0b`, because lime is unreadable on white.
  - **Other colours:** savings blue (`--highlight`), amber for 80%, red only for over budget/errors.
  - **Contrast:** all text tokens are ≥4.78:1 on page/card/card2 in both themes.
- **Meaning of colour:** the brand colour means "good for you" (money in, on track, a debt getting smaller). Ordinary spending is neutral ink, never red. Owing is amber.
- **Fonts:**
  - Manrope for all Latin text (headings 800, tight tracking).
  - **Almarai for Arabic.** New dependency `@fontsource/almarai`, Arabic subset, weights 400/700/800. Reason: it's Option E's Arabic face.
  - Removed: `@fontsource/montserrat` and `@fontsource-variable/cairo`, both no longer used.
- **Tagline:** "See where every pound goes" (Arabic "شوف فلوسك بتروح فين"), from Option E. It replaces "Your money, planned" on the splash, sign-in, README and the "Get the app" page.
- **Home:**
  - Open hero: the number sits on the page with the currency small in the brand colour, and a subline "X used of Y · N days left".
  - The sum (income − spent − saved − repaid) and the per-day amount sit in cards under it.
  - "This week" bar chart (Saturday to Friday, today in lime; current month only, because Home only has this month's expenses). Since 6.1.10 "Last 7 days", with its own request.
  - "Where it went" is a stacked bar plus a ranked list.
  - Logo on the left, Reports and Settings on the right.
- **Lists:** each entry is its own rounded Carbon row. Expenses are grouped by day with a per-day total.
- **Sign in:** no boxed card; big logo plus the tagline.
- **Logo (owner, 2026-11-23, "use 11 for now"): mark 11 "Budget line M".**
  - One M stroke drawn like a progress bar: brand colour = spent, quiet part = left.
  - Used in `web/public/icon.svg`, the PWA PNGs, the Android launcher icons (background `#0B0F0D`) and the splash PNGs.
  - In the app, `BrandMark` in `components/Brand.tsx` sits beside the wordmark on Home and sign-in.
  - Regenerate every icon with `node scripts/make-icons.mjs` (uses e2e's Playwright Chromium).
  - The old indigo icon is gone. A new APK is needed for the launcher icon and splash to change on installed phones (versionCode 6).
  - Other candidates stay on the canvas (Options A–F, marks 1–16).
  - **Wordmark rule (owner, 2026-11-23):** the last letter, **y** in Masrofy and **ي** in مصروفي, is always in the secondary colour (Lime; `--accent-text` in the app, which is `#3e6a0b` on light backgrounds).
  - Rounds 4 and 5 are on the canvas; copies are in `design/redesign-2026/logo-round4/`.
- **Not built yet:**
  - From Option E: a centre "+" in the bottom nav (needs 4 tabs; the app has 5).
  - From Figma: category chips instead of the Category dropdown, and folding receipt/split/currency into "More". The E2E tests drive these through the dropdown and visible fields, so they need test updates first.
## Design decisions (whole-app critique, 2026-11-22)
- **Home is a glance screen.**
  - The top card shows the sum (income − spent − saved − repaid = left), so "% used" and the amounts agree.
  - The full category list, and editing it, lives only on the Budget tab.
- **Status logic.** A plan of 0 with nothing done is "No plan" (grey), never "Goal met" (`rowMet` / `rowUnplanned` in `domain/calc.ts`).
- **Computed figures** (per day, averages, paces) are shown in whole units via `wholeUnits` (rounds towards zero).
- **Light-mode colours:** amber `#8a5a00`, red `#9e2f2f`, mute `#62637e`. All are ≥4.5:1 on their tints. Space Indigo stays the light accent (owner's theme).
- **Green means "good for you"**, not "cash in": in Loans, repayments are green and new loans are neutral.
- **Row delete buttons** are quiet grey icons. Removing them needs a delete inside each edit sheet first (keyboard/screen-reader route).
- **Sheets:** a submit button that is the form's last child stays pinned to the bottom (CSS only).

## 2.5.0 polish pass (2026-11-26; owner: "Polish only", every screen, Figma first)
- The tokens live at the end of `web/src/styles.css` ("2.5.0 polish pass"); spec board in Figma "Masrofy polish pass (Nov 2026)". Use them for new UI:
  - spacing on a 4px grid (12 between cards, 24 between sections);
  - radii 12 control / 16 button-row / 20 card / 28 sheet / 999 chip;
  - motion `--ease-out`, `--ease-drawer`, `--d-fast` 120ms, `--d-base` 200ms, `--d-sheet` 320ms; press scale 0.97 (controls) / 0.98 (cards, rows).
- **One accent.** Blue is not a second highlight (counts and badges are neutral). Red only means "over budget": in Reports, spending more is plain text, spending less is lime.
- **Healthy is quiet:** a budget row that is OK shows muted "OK" text, not a pill.
- **Arabic never gets letter-spacing** (`[dir='rtl'] *`), line height 1.6.
- **User text inside a translated sentence** (e.g. a category name in an alert) is isolated with `<bdi>`, never FSI/PDI characters: those end up in the text that tests, searches and screen readers see.
- Left out on purpose: removing trailing full stops (English text is the i18n key), bars to scaleX, settings-card icons, icon sizes.

## Settings structure (2026-11-26, after the Settings critique; owner chose "structure first", all fixes)
- Order: identity row → Account and security → Your month → Look and language → Your data → Help and about → **Danger zone last**. New settings go into one of these groups; nothing everyday goes below the Danger zone.
- Month start, carry-over and currency **stay in Settings** under "Your month" (owner's answer), not on the Budget tab.
- Rarely changed settings are one row that opens a sheet (month start), not an open control on the page.
- Anything that destroys or replaces data offers "Download backup first" in the same dialog or sheet (`confirmPassword(..., extra)`).
- Arabic "System" is «تلقائي» (fits one line); Arabic hints quote with «».

## 3.0.0 plan (2026-11-29): Smart forecast + Shared budgets (`docs/PLAN-3.0.md`)
- Owner's decisions: your share of a group expense is added to your budget only when you say yes (ask each time);
  invites by expiring link/code **and** by exact username; the weekly forecast nudge is **on by default** (Android,
  can be turned off); everything ships as **one 3.0.0** (no early 2.9 for the forecast).
- Groups break the "every row has one `user_id`" rule on purpose: every group route must check membership first.
- Phase B thresholds (keep them unless the owner asks): pace note only when the projected overshoot is ≥ 5% of the
  category's budget and it isn't used up already; Patterns says weekends vs weekdays only at 20%+ apart over 28+
  days (weekend = Friday + Saturday), "this month vs usual" only at 10%+ apart, and a repeating payment needs the
  same category + description in 3 of the last 4 calendar months with amounts within 10%. Recurring-added expenses
  are left out of all of it. The weekly forecast note speaks only on the change from fine to short, at most once
  per 7 days (state in `localStorage` `bm-forecast-note:<uid>`), notification id 1_000_003.
- Phase C decisions: shared amounts point at **group_members.id**, never users.id (a deleted account becomes
  "former member" with `user_id` NULL and its amounts kept). Non-members get **404** on every group route (same
  as a missing group). Only the owner invites (link or username) and renames; only the person who added or paid
  an expense can change or delete it (soft delete, `deleted_at`). Invite links are multi-use for 7 days (cap =
  members limit), revocable, the code shown once and stored as sha256. A group's currency is its creator's.
  Production is APP_ONLY, so a /join link opened in a phone browser shows the get-app page: the share text also
  carries the code for Groups → Join with a code.
- Friends + linked loans (owner, 2026-11-29; PLAN-3.0 Part 3, Phase D): friending is **request + accept** by exact
  username; a loan linked to a friend is **seen by both** (direction flipped, either side logs repayments, one shared
  record); friends are also picked for **group invites** and **split expenses** (their part becomes a linked loan).
- Loan requests (owner, 2026-11-29; PLAN-3.0 Part 3, Phase D): ask a friend for a loan → they approve/decline →
  they tap "I sent it" (optional transfer screenshot) → you're notified and it becomes a linked loan. Masrofy is an
  Android share target for images (InstaPay → Share → Masrofy) = new APK. Notifications stay local (no Firebase):
  shown when the other app opens/resumes or while open; real push would be a separate owner decision.
- Phase D decisions (2026-11-29): a linked loan entry is owned by its writer (`user_id`) and read by the other
  friend through `loan_links` with the direction flipped (`loansFor` in `server/src/friends.ts`); only the writer
  edits/deletes it; renaming a linked person is refused. Editing a split expense keeps its friend link while the
  person stays the same. Unfriending keeps past linked loans. Deleting an account copies its linked entries to the
  friend as plain entries first (`beforeAccountDelete`, also used by the admin delete). Loan request "I sent it"
  creates the lender's linked entry; "Not received" removes it. Proof screenshots count towards receipt storage.
  A personal "my share" expense (`expenses.group_expense_id`) follows shared-expense edits and is deleted with it.
- Phase E (owner, 2026-11-29): **group payments are two-step** like loan requests (payer marks, person paid
  confirms; recorded by the person paid = confirmed at once). **One live invite link per group** (a new one revokes
  the old). Approving a loan always confirms first. **Repeating shared bills** (monthly rent/internet in a group)
  come after 3.0.0, not before.
- What's new: add a `RELEASES` entry in `web/src/whatsNew.ts` (+ Arabic) with every release people will notice.
  It shows once per version for people who used the app before (tutorial done); new accounts skip it.
- E2E gotcha: data written through the API behind the app's back isn't shown after `page.reload()` for 30 s (the
  persisted React Query cache counts as fresh). Delete IndexedDB `budget-me-cache` before reloading.

## Themes replace accents (3.4.0, owner 2026-11-30)
- **No accent colours any more.** Owner: make them stand-alone themes with unique names; picked the Material set with light and dark versions. Five themes (3.6.9): Racing Green (default), Midnight Ink, Velvet, Stone, Espresso (3.9.10: Denim replaced Midnight Ink; see below). Each new theme has its own palette **and** surface style (ink rule / satin / smooth metal / crema + copper), not just a colour swap. Don't bring an accent picker back.
- All saved on the account (`users.theme`, CHECK in migration 021). `users.accent` stays in the table (append-only migrations) but means nothing; old app versions may still send it.
- New theme palettes live in one generated block at the end of `styles.css`; keep every text token ≥ 4.5:1 on bg, card, card2 and the lightest card surface in both modes when changing them.

## Aero themes removed (3.6.9, owner 2026-12-01)
- Owner: "entirely remove the Aero themes and scrub them from everywhere". Dark Aero and Frutiger Aero are gone from the web app, server (THEMES, migration 023 moves their users to Racing Green), Android icons and tests; their fonts (`@fontsource/noto-serif`, `@fontsource/ubuntu`) were uninstalled. Don't bring them back unless the owner asks.
- **Android:** the `.IconDarkAero` / `.IconFrutigerAero` launcher aliases stay in the manifest on purpose (Racing Green icon, never switched on, `AppIcon.RETIRED`): a phone that showed one must keep a launcher entry after the update. Never delete them. Racing Green's alias must stay named `.MainActivity`.

## Denim replaces Midnight Ink (3.9.10, owner 2026-12-02)
- Owner first asked to turn Midnight Ink into "midnight purple" and add Denim, then: "remove midnight purple entirely and replace it with denim". Themes then: Racing Green, Velvet, Stone, Espresso, Denim, Sea Glass (3.9.11: Velvet became Aubergine Ink).
- **Midnight Ink is gone** (web, server THEMES, Android icons). Migration 025 moves its accounts to Denim; `RETIRED_THEMES` (server `validation.ts`, web `theme.ts`, `theme-init.js`) maps `midnight-ink` → `denim` for old backups and device copies, and the old `blue` accent now means Denim. Don't bring it back unless the owner asks.
- **Android:** `.IconMidnightInk` stays in the manifest, retired like the Aero aliases (Racing Green icon, in `AppIcon.RETIRED`). Never delete it.
- **Denim** (`denim`, migrations 024/025, alias `.IconDenim`): faded indigo, thread-coloured highlight, a dashed "stitch" outline just inside cards and rows (`--stitch`). An older APK ignores the Denim icon request (`AppIcon.isKnown`), so its launcher stays as it was until the new APK.
- **Sea Glass glass bar** (owner compared it with XP, Vista, 7 and Apple Liquid Glass, then picked "B · Glass bar"; replaces the 3.10.2 card frost): cards are solid again. Only the bottom bar is frosted glass (`--glass-bar` 52% dark / 58% light, `blur(34px) saturate(150%)`, inside `@supports`, otherwise solid). Sheets and dialogs stay solid, because behind them is only the dimmed page. Labels measured ≥ 4.78:1 dark and 5.61:1 light; scrolling stays at 60 fps. Don't lower the tint without re-measuring contrast. Don't copy Vista-style shine or text glow.
- **Testing glass:** headless Chromium screenshots do NOT draw `backdrop-filter` over app content (text stays sharp); use `chromium.launch({ headless: false })` for glass screenshots. Scratch scripts must pass `PUBLIC_DIR` from the build being tested, or both "before" and "after" show the same build.
- **Sea Glass** (`sea-glass`, migration 026, alias `.IconSeaGlass`, 3.9.10): picked by the owner from a third round of five ideas (Sea Glass, Onyx, Wine, Copper, Rosewood). Deep teal with a frosted mint highlight; cards have a soft frosted top edge. Six themes now.
- Theme ideas the owner passed on: round 1 (Petrol/Nile, Oxblood, Brass/Lapis, Moss, Newsprint: "don't look the best"), round 2 (Terracotta, Mono, Glacier, Lavender; Denim taken), round 3 (Onyx, Wine, Copper, Rosewood). Don't re-offer them as new.
- Theme design ideas never use Egyptian references (owner).
- Shared theme rules use `:root[data-look]` (every theme except Racing Green sets it), so a new theme needs no selector-list edits. A new theme still needs: `theme.ts` (THEMES, THEME_INFO, THEME_TONES), its CSS blocks + tones + `--mark-band/--mark-soft`, `theme-init.js`'s list, server THEMES + a migration, Arabic name, `theme-icons.mjs` + `AppIcon.ALIASES` + a manifest alias.

## Version numbers (owner, 2026-12-02)
- A release that needs a **new APK** bumps the **middle** number (3.10.1 → 3.11.0) together with Android `versionCode`. A **web-only** release (phones get it through remote-URL mode) bumps only the **last** number (3.10.0 → 3.10.1), with no APK and no `mobile/` version change.
- The owner still picks each version, and may override the rule: 3.10.4 (2026-12-03) is an APK (versionCode 18) on the last number, the owner's choice over 3.11.0. Always offer the rule's number first and let them choose.

## Fixes from the 3.9.10 review (owner: "fix the add expense default and rent alert")
- **A budget used exactly is not an alert.** `budgetAlerts` skips level `'full'`, so a bill paid in full (rent 6,000 of 6,000) raises no Home banner, Budget badge or notification, and its row keeps the normal colour. The row still says "Used up". Only over budget (red) and from 80% (amber) alert.
- **Add expense default** (when nothing is remembered from the last save): `mostUsedCategory` counts this month's expenses per category, ties going to the most recent. It no longer sums money, so one big rent can't win over daily coffees.

## Performance pass (after 3.9.11, owner asked to "rewrite the app with ponytail so it runs smoother")
- No rewrite (owner agreed to measure first). Measured on a Pixel 7 profile with CPU slowed 4x, A/B over 12 runs per build (scratchpad scripts, not in the repo): scrolling and tab switches have no long tasks; tap + and back to Home ~140–200 ms (under the 200 ms "laggy" line).
- **Kept:** the rarely used pages (Admin, Loans, Reports, Savings/GoalDetail, Groups/JoinGroup, GroupDetail, Friends, Settings) are `React.lazy` in `App.tsx`. Cold start's longest block 453 → 391 ms; warm start unchanged. Offline still works because `vite.config.ts` lists every built .js in sw.js's install precache.
- **Tried and dropped:** caching `Intl.DateTimeFormat` for the date helpers (no measurable change); removing the body scroll lock while a sheet is open (no change). The add sheet's cost is drawing a large form, with no single waste.
- Measure with an A/B of two builds over many runs: single 3-run medians on this PC are too noisy to judge a change.

## Aubergine Ink replaces Velvet (3.9.11, owner 2026-12-02)
- Owner: "remove velvet and make it a dark purple", then wanted options: of A Midnight Purple / B Amethyst / C Aubergine / D Violet and Gold they asked for "aubergine but darker and richer", and picked **Aubergine Ink** from four aubergine variants (Deep, Ink, Ripe, and Silver). Nearly black (`#050308`), ink-purple band `#1f0f33`, highlight `#b79fd6`.
- Id `aubergine`; migration 027 moves Velvet accounts; `RETIRED_THEMES` maps `velvet` → `aubergine` (server, web, theme-init); old `mauve` accent → `aubergine`. `.IconVelvet` stays retired in the manifest (Racing Green icon); new alias `.IconAubergine`.
- Themes now: Racing Green, Aubergine Ink, Stone, Denim, Sea Glass (Espresso removed in 5.0.7).

## Splash "B · Theme tile" (3.9.10, owner 2026-12-02)
- The loading screen (index.html first paint and `Splash.tsx`) draws the tile in the theme's icon colours (`--mark-band` / `--mark-soft`, the same as its Android launcher icon) with a thin running line instead of the three hopping dots. `theme-init.js` now sets `data-look` before first paint so the tile is right from the first frame.
- Android: `drawable/splash.xml` = night colour + the 80dp tile (`drawable-*dpi/splash_tile.png`, from `scripts/make-icons.mjs`) centred, so it never stretches; the old full-screen `splash.png` bitmaps are gone. `windowSplashScreenBackground` is the same night colour, so Android 12+ shows the theme's launcher icon on it.
- Known gap: the native splash can't know the theme or light mode (it runs before the web app), so it is always Racing Green on night; the web screen then switches to the theme. Needs a new APK to reach phones.

- **Theme surfaces must skip `.list` and `.card.hero`** (3.5.1 bug): a `.list` is a see-through wrapper around separate row cards and a hero total sits on the page. Give the theme's surface/shadow to `.list > .swipe, .list > .list-item` instead.


## Repeating shared bills (3.2.0, owner's choices 2026-11-30)
- **Ask first**: nothing is added by itself. A due date shows "<name> is due · Add / Skip" in the group; Add opens the shared-expense form filled in from the bill (the amount can change) and saves through `POST /groups/:id/expenses` with `bill: { id, date }`. "Add your share to your budget?" is asked every time, as for any shared expense.
- **Monthly** (day 1–31, 29–31 = the month's last day when shorter) **or weekly** (0 = Sunday … 6 = Saturday). Up to 6 open dates per bill are listed; older ones drop off.
- **Who**: any active member can Add; changing a bill is for who set it up or pays it; Skip and Remove also for the group owner (nobody quietly skips the rent). The payer gets the `bill_due` inbox item.
- A bill stores its split as JSON (`parts`) and is checked with the same `splitAmount` rules. Removing a bill keeps the times it was already added.

## Home-screen widgets (3.1.0, owner chose the set 2026-11-30)
- Four widgets, one data path: the web app computes everything (`widgetText` in `web/src/widget.ts`) and sends already-translated text via `BudgetNative.updateWidget`; `BudgetWidget.save` stores it and redraws all four providers. **Snapshot, not fetch**: widgets never call the API and hold no token; numbers are as fresh as the last time the app was open. A server-fetching widget would need a separate read-only widget token: not built on purpose.
- Privacy rule: no amounts (nor %/status) on any widget while App lock is on, when signed out, or when Settings → App lock → "Show amounts on home-screen widgets" is off (localStorage `bm-widget-amounts:<uid>`, this phone only). The Quick add 1×1 never shows money.
- Colours follow the app's dark tokens (`--accent` #8FB59C ok, `--amber` warn = forecast heading over, `--red` over). The 2×2 ring is three ProgressBars (one per colour) because RemoteViews can't recolour one before Android 12.
- The web build is remote (masrofy.online), so the new fields reach a 3.0.0 APK too; it just ignores them. The new widgets need the 3.1.0 APK.

## Racing Green Tonal (2026-11-29, owner's choice; replaces Night + Lime)
- **Why:** Night + Lime looked like inDrive's brand (acid lime on black) and didn't fit Masrofy. The owner looked at 15 schemes in three rounds, found the brighter ones "too bright", and chose **Racing Green Tonal**: one green in several depths.
- Tokens (`styles.css` top): band `--band` #004225 (British racing green) with `--on-band` #E8F0EA / `--on-band-2` #B9CCBF; the only highlight is sage #8FB59C (`--accent`/`--accent-text` in dark, `--lime` everywhere = the soft colour); dark page #09110D, cards #121C17; light page #EEF2EF, light buttons racing green with pale labels. Over budget on the band is #FF9C8F. Red and amber keep their meanings.
- **Never reintroduce lime or a hard-coded ink-on-lime.** The band's colours come from `--band`/`--on-band*`; the + button uses `--accent`/`--on-accent`.
- Accent picker = five muted **tonal pairs** (deep band colour + soft highlight): green (default), blue "Midnight blue", mauve, slate, coffee "Ahwa". Migration 015 moved saved accents (lime→green, sky→blue, violet/pink→mauve, lemon→coffee). Supersedes the 2.6.0 list below.
- Icons and splash: sage wallet on racing green (`scripts/make-icons.mjs`, `web/public/icon.svg`, Android adaptive background #004225, native splash #09110D, widget and notification tint recoloured). Supersedes "dark ink on lime" (2.4.2).
- Owner's taste: muted and deep over bright; prefers schemes with a real-world story.
- **Tones (tiles, goal cards, More icons, automatic category colours)**: the soft halves of the accent pairs, at the sage's lightness, each with its own deep ink: sage, sand, dusty blue, mauve, clay, slate, olive (`styles.css` `--mint/--sand/--sky/--lavender/--coral/--pink`, `CategoryIcon.tsx` `TONES`). The lime-era bright pastels are retired: they out-shouted the band and the yellow read as the amber warning (Impeccable colour critique, owner chose "Tonal pairs"). User-picked category colours (Green, Gold, Red…) are the user's and stay as they are.

## Moments and delight (2026-11-29, owner picked each option)
- Delight only at moments that earn it: a save (count + toast with Undo), a goal reached (one-time sheet), a debt cleared (note + Settled list), a new month (one-time wrap-up sheet), the splash (arrow draws up). Routine taps get no flourish. No streaks, badges, confetti or sounds (money apps turn those into guilt).
- Goal and loan moments fire only when the line is **crossed while the app is open** (the first data is the baseline), so opening the app never replays old wins. Each goal is celebrated once ever (`bm-goal-reached:<user>:<goal>`); the wrap-up once per month (`bm-wrapup:<user>:<YYYY-MM>`), never over the tour or the permissions screen, and only from numbers fetched after the screen opened (the offline copy may predate the month's end).
- Haptics: on by default (owner), Android app only in Settings, saved per phone (`sb-haptics`). Light tap = saved; warning pattern = this expense took its category over budget; success = goal reached / debt cleared.
- The splash arrow is a cut-out, so it "draws" by a cover strip (wallet ink) retracting along it, clipped to the arrow + wallet; React's copy continues the first-paint animation (negative delay) instead of restarting.

## Accent colours (2.6.0, owner's choice 2026-11-26)
- Five accents: **Lime** (default), **Sky**, **Violet**, **Pink**, **Lemon**. Offered and not chosen: Mint, Aqua, Periwinkle, Coral, Mango (the last two sit too close to the red/amber alerts).
- **Saved on the account** (`users.accent`, `PUT /settings { accent }`, in backups), so every device follows it. The device keeps a copy (`sb-accent`) only so the splash and sign-in open in the right colour. Light/dark stays per device.
- Each accent = a bright value (dark-theme accent, Home band, light-theme button labels) + a darker ink for text in the light theme; night ink on the bright value and the ink on white are both ≥ 4.5:1. Values in `styles.css` ("2.6.0 accent colours") and swatches in `theme.ts`; the server list is `ACCENTS` in `validation.ts` + the CHECK in migration 014 (keep all three in step).
- New UI must use `--accent` / `--accent-text` / `--lime` / `--on-accent`, never a lime hex, or it won't follow the accent. Category colours (`PALETTE`), the app icon and the splash stay lime (the icon would need a new APK).

## Security decisions (0.6.1)
- 2026-11-21: Admin powers: reset codes and removals need the acting admin's password; admins from `ADMIN_USERNAMES` can't act on other admins, only `owner` can; nobody makes a code for `owner`. Why: one stolen admin session must not take over everyone.
- 2026-11-21: Failed sign-ins: 10 per account+network, 200 per account overall (`accountFailLimit`) per 15 min. Why: a per-account-only limit let anyone lock out any user (incl. owner).
- 2026-11-21: Loan entries with `expense_id` (from a split) are read-only outside their expense: PUT/DELETE `/loans/:id` → 400, deleting that person → 400.
- 2026-11-21: Money input: with no dot, `d,dd` / `d,d` at the end is a decimal comma; any other comma is a thousands separator. Exchange rates: a comma is always decimal (`parseRate`).
- 2026-11-21: Backups are only kept if the plain dump ends with `PostgreSQL database dump complete` (no `pipefail` in `sh`).

## Accounts and email (0.6.3)
- 2026-11-22: Sign-up requires an email (unique, lower-case) and a strong password: 8+ chars with lower, upper, number, special (`passwordProblems` in `server/src/validation.ts` = `PASSWORD_RULES` in `web/src/components/PasswordRules.tsx`; keep them the same). Owner's request with a reference screenshot. Old accounts keep their passwords and may have no email.
- 2026-11-22: Email must be **free**: plain SMTP via nodemailer; documented free options Gmail app password / Brevo. No paid API.
- 2026-11-22: `createApp` defaults to the strict rules; older server tests pass `requireEmail: false, strongPasswords: false` (`setSignupPolicy` is module-level like `setAdminUsernames`). `email.test.ts` covers the strict rules.
- 2026-12-25 (6.1.2, owner picked idea 4 of five for "6.2"): **Save on payday**. Payday = the budget month's first day (`month_start_day`); the amount is the goal's own "Planned per month", so there is no second amount. It always asks, never saves by itself, and only records a normal deposit. `goals.payday_done` = day last answered (or switched on), so changing the start day keeps working. Taken from the account the income lands in, unless another is picked. The other four ideas (bank message by share/paste, weekly and yearly bills, confirming emails, price changes on bills) were not picked yet.
- 2026-12-28 (6.1.6, owner: "rework the admin page to match too"): the same rows, glasses and thin lines as the other pages (`.admin-unlock` shares the pop-up forms' rows). Actions on a person live in the sheet their row opens. No "What's new" entry: only the admin sees this page. A new `audit()` action needs its words in `auditText` (Admin.tsx).
- 2026-12-28 (owner: "remove the whole thing"): the hidden theme found by holding the profile picture (tried as Doom, then as our own "Hellfire") was removed before it was ever released, with its fonts, icons, words and migration 040. Don't bring it back unasked.
- 2026-12-25 (6.1.5, owner: "rework the sign in and offline pages to match too"): the same rows as the pop-up forms. On sign-in the label is above the text, not beside it: an email address doesn't fit in half a row. The offline page shows its own message, not `OfflineBar` as well.
- 2026-12-25 (6.1.4, owner: "rework the pop-up forms to match too"; picked **A, "big number, plain rows"** of three): the look is CSS scoped to `.sheet`/`.dialog`, so sign-in, the tutorial and other pages keep their boxes. `Field` (ui.tsx) renders `.is-row` or, with `big`, `.is-big` (one per form, first in the form); `icon` is a name from `FIELD_ICONS` and only shows in pop-ups. A row has no box, so `Field` gives an empty text input the placeholder "Type here"; an input that isn't Field's only child needs its own. The chosen chip is a ring, so the save button is the only solid accent. Friends' faces are `.faces`: they had taken over `.stack`, the column of buttons.
- 2026-12-25 (6.1.3, owner: "rework the whole settings tab"; picked **C, "everyday things first"** of three rendered options): Settings has no cards. The look (theme, dark/light, language) lives on `/settings` itself, so the "Look and language" area is gone (`/settings/look` falls back to `/settings`); Reminders is listed only in the Android app, where it does something. Every page inside is made of `components/SettingRows.tsx` (`SetRow`, `SetSwitch`, `SetField`, `SetGroup`). App lock and two-step sign-in are switches that open their form and move only once it is done. "n of 3 on" counts the email, two-step sign-in and the app lock (this phone). Theme jars wear their own water through the `.look-<theme>` classes: a new theme needs one next to its `--water` and `--sec-band`.
- 2026-12-24 (6.1.1, owner): **"Forgot password?" says when no account matches** (404 `no_account`; 409 `no_account_email`). It used to answer the same for everyone, and people waited for emails that were never sent. Little is given away: sign-up already says when a name or email is taken, and 5 requests per network per 15 minutes stay. An emailed code no longer cancels one an admin made. `update.sh` keeps the app's log first (`logs/`, 14 days), because replacing the container deletes it.
- 2026-11-22: No email verification step on sign-up (a typo means that account can't use email reset until fixed in Settings; admins can still make codes).

## Workflow (owner's rules)
- 2026-11-21 (later): the owner asked to **commit and push to GitHub after each finished phase** (tests green first). Before that: never commit or push until the owner says so. Why: the owner reviews first. (This overrides "one branch + PR per phase" in `CLAUDE.md` until the owner asks for branches/PRs. Commit as `ygyoussefgouda-art@users.noreply.github.com`; never put the owner's private email in commits or requests.)
- 2026-11-21: Standalone project: don't touch anything outside this repo.

## Architecture
- 2026-11-21: Stack: React 18 + Vite 5 + React Query (web), Express 4 + Zod + pg (server), PostgreSQL 16, Docker Compose project `budget-me` on one Linux VPS, app bound to `127.0.0.1:8090` behind nginx/Caddy HTTPS.
- 2026-11-21: Local dev uses **PGlite** (embedded Postgres) via `DB_DRIVER=pglite`; tests run against it too.
- 2026-11-21: Sessions are stored in Postgres, cookie-based, 14 days idle / 30 days max. Passwords: scrypt.
- 2026-11-21: Receipts are stored **in Postgres** (`receipts.data` bytea), quota per account `RECEIPT_QUOTA_MB` (200). So DB backups include receipts.
- 2026-11-21: Deletes go to a `trash` table for Undo; purged every 5 min.
- 2026-11-21: Offline entry: expenses queued in IndexedDB (`budget-me-offline`) with a client-made `clientId`; the server creates at most one expense per `clientId`.
- 2026-11-21 (0.6.0): Server logs = pino JSON lines on stdout (`server/src/log.ts`), one line per /api request (method, path without query, status, ms, userId, reqId). `/api/health` logs at debug only. Silent under vitest. (Log new events with `log.info/warn/error({ ...fields }, 'msg')`, never `console.*`, never bodies.)
- 2026-11-21 (0.6.0): Every /api answer has `X-Request-Id`; unexpected 500s return `{ error, requestId }` and the web appends "(ref. xxxxxxxx)" to the message.
- 2026-11-21 (0.6.0): `APP_VERSION` on the server is read from `server/package.json` (prerelease suffix stripped); the web has its own in `web/src/version.ts`. They must match: `/api/version` `web` differing from the page's version makes the app show "A new version is ready".
- 2026-11-21 (0.6.0): Service worker no longer calls `skipWaiting()` on install. A new worker waits; `UpdateBar` → `applyUpdate()` posts `SKIP_WAITING` and reloads on `controllerchange`. First install still activates at once (no controller).
- 2026-11-21 (0.6.0): Client crashes (ErrorBoundary, window `error`, `unhandledrejection`) go to `POST /api/client-errors` (public, before `requireAuth`, CSRF header needed, rate-limited). API 4xx/offline errors are not reported.

## Android app (decided in hand-off, 2026-11-21)
- **Capacitor, Android only**, in a new `mobile/` folder. No UI rewrite.
- **Remote URL mode**: the APK loads the live VPS site (`server.url`). Why: web deploys update the app instantly; cookies, CSRF Origin check and relative `/api` paths work unchanged. (A new APK is only needed for native changes.)
- **Self-update**: VPS-hosted `latest.json` + signed APK, checked in-app, SHA-256 verified, installed via the system installer. Spec: `docs/ANDROID_SELF_UPDATE.md`.
- **Permissions**: Android can't grant runtime permissions at install time → first-run "Set up permissions" screen with "Allow all". Prefer the Photo Picker (no media permission). No `MANAGE_EXTERNAL_STORAGE`, no battery-optimisation exemption.
- **Notifications**: local notifications only, no Firebase/FCM.
- **APK download**: open link (owner's answer 2026-11-21).

## Android app as built (0.6.5)
- 2026-11-22: Native code is one **Java** plugin, `BudgetNativePlugin` (self-update, fingerprint unlock, open app settings), not Kotlin: no Kotlin Gradle plugin to set up, and no third-party code in the update path. Registered in `MainActivity` before `super.onCreate`.
- 2026-11-22: The web app calls Capacitor plugins **by name** (`registerPlugin('Camera')` etc. in `web/src/native.ts`); only `@capacitor/core` is a web dependency. The plugin packages live in `mobile/package.json`.
- 2026-11-22: `allowBackup=false` + data-extraction rules: the PIN hash, offline copy and queued expenses never go to Google backups.
- 2026-11-22: Not verified on a device yet: the APK has only been built by CI. Things to check first: bridge with our CSP, update install, BiometricPrompt, notification permission on Android 13+.

## Operations and two-step sign-in (0.6.6)
- 2026-11-22: Alerts are free channels only (ntfy topic / Telegram bot / webhook) from `deploy/lib.sh`; scripts read `.env` with `load_env` (no `source`, no execution). The alert channel is still the owner's choice.
- 2026-11-22: No GHCR image: the VPS builds from the repo (`deploy/update.sh`). The **Deploy** workflow only SSHes in once the owner adds `VPS`/`VPS_SSH_KEY`/`VPS_KNOWN_HOSTS`.
- 2026-11-22: Two-step sign-in = TOTP in `server/src/totp.ts` (node:crypto only, RFC 6238 vectors tested) + 8 hashed backup codes. Login with it on returns `{ twoFactor, ticket }` (no session) → `POST /auth/login/2fa`. Codes can't be reused (`totp_last_step`). An email password reset does **not** turn it off; an admin can (`/admin/users/:id/disable-2fa`, same rules as reset codes).

## Owner answers (2026-11-21)
- Android `appId` = **`com.budgetme.app`** (never change it: it is the update identity).
- APK download = **open link** (no sign-in needed). Manifest and APK are public; integrity comes from SHA-256 + Android signature checks.
- APK is built in **GitHub Actions** (the owner's PC has no Android SDK). Release signing needs the owner to add the keystore as repo secrets; without them CI builds a debug APK.
- Off-site backups: **target decided later**; `deploy/backup-offsite.sh` works with any rclone remote.

## Open questions (move to a section above once answered)
- Production domain: ? (only needed at APK build time as `BUDGET_ME_URL`)
- Alert channel (email / Telegram): ?
- Where the signing keystore is kept: ?
- Signing certificate SHA-256 fingerprint (not secret): ?
- GitHub Actions allowed to SSH-deploy to the VPS: ?

## Gotchas
- 2026-11-22: React Query `gcTime` is a `setTimeout`: values above ~24.8 days (2^31 ms) overflow and fire at once, dropping cached data. Offline copy uses 7 days. Also store a JSON copy in IndexedDB: the raw dehydrated cache can't be structured-cloned.
- 2026-11-22: Offline copy (IndexedDB `budget-me-cache`) holds the signed-in account's data on the phone; `clearKit()` also deletes it, so every sign-out path must call `clearKit`. Order matters: first set `['me']` to null and remove queries, **then** `await clearKit()` (a late throttled save could otherwise write the signed-in copy back; seen on CI). The `me` query also uses `refetchOnMount: 'always'` so a saved copy never stands in for a real session.
- 2026-11-21: `legacy-flutter/` exists only on the owner's PC and is git-ignored (`.gitignore`). The README mention was removed in 0.6.0.
- 2026-11-21: `scripts/*.cmd` assume a portable Node at `D:\devtools` on the owner's Windows PC.
- 2026-11-21: Rate limits key by IP with IPv6 grouped by /56 (`ipKey` in `server/src/app.ts`); behind a proxy set `TRUST_PROXY` correctly or every user shares one limit.
- 2026-11-21: Production refuses to start if a password in `.env` still contains `change-me` or `POSTGRES_PASSWORD` < 16 chars.
- 2026-11-21: Service worker cache name is `sb-shell-v4` (0.6.0) in `web/public/sw.js`; bump it when the shell changes. Even without a bump, open apps learn about a new deploy from `/api/version`.
- 2026-11-21: Version bump touches: `web/package.json`, `server/package.json`, `e2e/package.json` **and their `package-lock.json` top-level `version`**, `web/src/version.ts`, README title, E2E/Server tests that assert the version (`e2e/tests/reliability.spec.ts`).
- 2026-11-21: Owner's PC: git/gh/node are portable in `D:\devtools` (`mingit\cmd`, `gh`, `node-v22…`), not on PATH. Only Java 8 is installed (no JDK 21 / Android SDK).
- 2026-11-21: Playwright: `page.route()` still intercepts `/api` calls with our service worker active (it never handles `/api`), so E2E can fake API answers.
- 2026-11-21: Android refuses to install an update with a lower `versionCode` or a different signing key. Losing the keystore = users must uninstall.
- 2026-11-23: Release key on the owner's PC: `D:\keys\masrofy-release.jks` (outside the repo); `mobile/android/keystore.properties` points at it with empty passwords, which are given as env vars at build time. GitHub has the non-secret signing values (`ANDROID_KEY_ALIAS`, `BUDGET_ME_URL`, `EXPECTED_CERT_SHA256`); the owner adds the keystore and the passwords.
- 2026-11-23: Browsers keep a site's tab icon even after the file changes: when the logo changes, bump the `?v=` on the icon links (`index.html`, `get-app.html`, `manifest.webmanifest`).
- 2026-11-24 (Orion Store listing, owner's choices): licence GPL-3.0; contact Gmail stays; internal docs stay in the (already public) repo. A tag `android-vX.Y.Z` must match `mobile/version.json` versionName (raise versionCode first); the release job then checks the signature hard (fails without apksigner or `EXPECTED_CERT_SHA256`) and creates the GitHub Release with `masrofy-X.Y.Z.apk` (Orion reads it). Orion submissions = an issue in RookieEnough/Orion-Data titled "App Submission" with a JSON array (no Finance category: Productivity). Store images: `docs/store/` (demo data only).
- 2026-11-24 (owner's request, replaces the 0.6.3 "no repeat field on sign-up"): sign-up and the "Forgot password?" new-password step ask for the password twice ("Repeat password", live match hint), like Settings → Change password. E2E helpers fill it.
- 2026-11-24 (2.1.2): `fmtMoney` joins amount and currency with a no-break space (U+00A0) and `shortDate`/`periodLabel` use no-break spaces too, so "EGP" or a year never wraps alone. E2E regexes must use `\s`, not a literal space, around them (getByText with a string is fine). `HeroAmount` (ui.tsx) is the one way to show a screen's top number.
- 2026-11-24 (2.1.1, owner's choices after the tutorial critique): the first-run tour is 5 short steps where you do things (payday, income, where things are, first expense), all over Home; it ends on Home ("Log an expense" opens quick add, "Later" just closes). Don't grow it back into a feature list: explain features where they live. Android-only features get one "Get the Android app" line in the browser. Esc closes it for now (shown again next time); Skip / finishing marks it done.
- 2026-11-25 (2.2.0, owner): the time of day is on expenses only (not savings, loans or extra income). Stored as text "HH:MM" in `expenses.time_of_day` (the phone's local clock, no timezone), optional; an edit that doesn't send `time` keeps it, `null` clears it. Lists sort date, time (no time last), id.
- 2026-11-25 (2.2.0, owner): extra income is separate entries (`incomes`), on top of the fixed `month_budgets.income`; `MonthSummary.income` = fixed + extra (`fixedIncome`, `extraIncome` kept apart). "Same as last month" copies only the fixed income. Recent activity can't sort by creation time (savings and loan entries have no `created_at`): it stays date, id.
- 2026-11-25 (2.2.0, owner): Settings is reached from More only; Home's header keeps just Reports. Budget alerts open the category's expenses this month, not the Budget tab.
- 2026-11-26 (2.4.2): anything shown over the tour must be portalled to <body>: the tour makes #root inert, so a full-screen layer inside #root looks fine but ignores every tap (this broke the Android permissions screen).
- 2026-11-26 (2.4.2, owner): the logo is the owner's wallet-with-rising-arrow (svg in `scripts/mark.mjs`, art bounds `285.83 0 360.85 341.41`). Icons = dark ink #2E3833 on lime #B8F25C; splash = lime on Night; in-app mark = `--accent-text`. Regenerate all icons with `node scripts/make-icons.mjs` and bump the `?v=` on icon links.
- 2026-11-25 (2.4.0, owner after the critique): a read budget alert keeps its amber/red while the category is still close or over; "read" only removes the dot and the Budget badge (opening Budget still reads them all). Replaces the 2.2.1 "read alerts turn grey".
- 2026-11-25 (2.4.0, owner): Arabic screens show Arab currencies as Arabic abbreviations (EGP ج.م, SAR ر.س, AED د.إ, KWD د.ك, QAR ر.ق, JOD د.أ); USD/EUR/GBP stay codes. Always go through `fmtMoney` / `curLabel`, never print `user.currency` directly.
- 2026-11-25 (2.4.0): there is ONE Add expense sheet (AddExpenseProvider); don't add another. Its rarer fields live under "More details".
- 2026-11-25 (2.3.0, owner): ONLY the account with email ygyoussefgouda@gmail.com (username youssef_gouda) is admin, via `ADMIN_EMAIL` in the VPS `.env`. Mohamed is not an admin. With ADMIN_EMAIL set: no other admin path, admin pages 404 for others, two-step sign-in required, unlock (password + code) per session for 15 minutes. Without ADMIN_EMAIL (tests, self-hosting) the old owner/ADMIN_USERNAMES rules apply with no gate. Usage stats are counts only (`activity_days`), never names or budget data.
- 2026-11-25 (2.3.0, security): the React Query offline copy is owned by one account (`bm-cache-owner` in localStorage); App.tsx wipes it when another account (or nobody) is signed in. Two-step code tries are written before checking; wrong codes are also limited per account in memory (`codeLocked`/`codeFailed` in twoFactor.ts, one app container).
- 2026-11-25 (2.3.0, owner): amount fields show thousands separators while typing (`groupThousands`/`ungroupThousands` in money.ts); the value passed around stays plain text without them.
- 2026-11-25 (2.2.1, owner: "it still looks like you didn't read it"): budget alerts have a read state (`web/src/alertsSeen.ts`, localStorage `bm-alerts-seen:<uid>`, per device). Read = tapped, "Mark as read", or the Budget tab opened. Read alerts are grey and leave the Budget badge; an alert is one category + level (warn / full / over) + budget month, so the next level or a new month is new again. Android notifications already fire once per category and level (`bm-notified`).
- 2026-11-25 (2.1.5): every way of moving through the tour (Next, Back, arrow keys) goes through `go()`, which saves the income and the PIN when leaving their steps; never `setI` directly. The tour stays mounted, so state that can change outside it (the app lock) is re-read when its step shows, not once on mount. Buttons that POST from an Enter key need a ref guard (`busy` state is one render late).
- 2026-11-24 (2.1.0, owner chose "Both" after the critique): new accounts get six starter categories (icons, no budget) in the sign-up screen's language (`insertStarterCategories`, `STARTER_CATEGORIES` env, on unless "false"; E2E turns it off), AND Add expense has "+ New category" so an empty account never dead-ends.
- 2026-11-24 (2.1.0): one sign rule everywhere: "+" (money coming to you / into a goal) in green, "−" (going out) in ink. The Home band's breakdown (Spent / Saved / Repaid) has no signs: it is where the income went, not losses. The band's bar fills with what is LEFT.
- 2026-11-24 (2.1.0): Home is a glance: band, quick actions, This week, alerts, goals, upcoming, top-3 "Where it went", recent. The four number tiles and "Budget usage" were removed; the ring is on Reports (`WhereItWent`).
- 2026-11-24 (2.1.0): a goal shows one timeline: with deposits, the real-pace forecast; the "About N months at <plan>" line only before that.
- 2026-11-24 (2.1.0): money in Arabic is wrapped in a left-to-right isolate (U+2066…U+2069) by `fmtMoney`, so "6,000 EGP" never shows as "EGP 6,000". Only when the page is RTL: English text and E2E strings are unchanged.
- 2026-11-24 (2.1.0): expense date = Today / Yesterday / another day chips; the native date input sits invisibly over the third chip (aria-label "Date"), so dates show as "22 Nov", never 11/22/2026.
- 2026-11-24 (2.1.0): form fields use `--field-line` (≥3:1) and every control is ≥44 px to tap (pseudo-element hit areas on chips and small icon buttons).
- 2026-11-23: Owner's request: an Android phone's browser is asked once, before sign-in, to download the app (`AppOffer` in `AndroidApp.tsx`; the answer is kept in localStorage `masrofy.appOffer`). Not shown on iPhone or computers (the APK can't run there), nor inside the app.

## Dependencies added (with reason)
- 2026-11-22: Dev tools upgraded for advisories (they never ship): Vitest 2→5 (server needs `vite` as a dev dependency for it), Vite 5→8, `@vitejs/plugin-react` 4→6, Playwright 1.49→1.65 (run `npx playwright install chromium` after).
- 2026-11-22: `react-router-dom` 6→7 (web): fixes two moderate advisories (GHSA-wrjc-x8rr-h8h6, GHSA-337j-9hxr-rhxg); library mode, no code changes needed.
- 2026-11-22: `@capacitor/core` (web) and Capacitor 8 packages in `mobile/` (android, app, camera, filesystem, haptics, local-notifications, share, splash-screen, status-bar): the HANDOFF's chosen native shell; all official Capacitor plugins. `androidx.biometric` (Android): Google's library behind BiometricPrompt.
- 2026-11-22: `@tanstack/react-query-persist-client` (web): official add-on of React Query for the Phase 6 offline copy; we wrote the IndexedDB persister ourselves (no idb library).
- 2026-11-22: `nodemailer` (server): sends "Forgot password?" codes over any SMTP server, so the owner can use a free provider (Gmail app password / Brevo free plan); the most used Node mail library, no paid service.
- 2026-11-21: `pino` ^9 (server): structured JSON logging asked for by HANDOFF Phase 1; small, fast, widely used, no transports needed (Docker collects stdout).

## Settings is a menu (3.6.0, owner 2026-12-01)
- Owner: declutter Settings; picked "Menu" of three rendered layouts. `/settings` = identity card + six area rows; each area is `/settings/<area>` (account, month, reminders, look, data, help). New settings go into the right area, not onto the menu page. The Danger zone is the last thing in Account and security.

## Stone is Concrete (4.1.3, owner picked it from five ideas, 2026-12-06)
- Owner scrapped square and hexagonal Stone, then picked **Concrete** from Pencil / Slate & chalk / Night gauges / Concrete / Blueprint. The theme keeps the name "Stone" and the id `stone` (saved on accounts).
- Warm stone greys (dark bg #1b1a19, light bg #f1eeea), band #4a4742 with a 6px speckle, `--surface-shadow: none` with 1.5px outlines, one accent: #ff8a3d in dark, #b84508 in light (white text needs it darker for 4.5:1). The band's bar is always orange.
- Corners: `:root[data-look='stone'] body :not(.switch) { border-radius: 2px }`. On/off switches stay round on purpose. Don't add rounded components to this theme.
- The brushed texture stays gone (owner, 3.6.9).

## Smoother everywhere (4.1.2, owner picked every option + "and more", 2026-12-06)
- Same "quiet and quick" rules as 3.12.0 (one ease-out curve, 0.2-0.3 s, numbers ~0.4 s, nothing hidden if an animation never runs, reduced motion = off or a short fade). No new dependency.
- **Switches:** `Segmented` sets `--seg-i/--seg-n/--seg-o`; one `.segmented::before` highlight slides (mirrored in RTL, `--seg-active` per theme, Stone 8px corners). The active button's own background is transparent; don't give it one back.
- **Month slide:** `useSlideOnChange` in MonthBar keys off `dataMonth` from `useApp()` (undefined while a new month loads), so the slide starts when the numbers are there. Things holding the `.fab` only fade (a transform would carry the fixed button).
- **Numbers:** `HeroMoney` (ui.tsx) wraps `useCountTo`; Home's hero now also glides on a month change (resetKey is constant).
- **Fold-outs:** pure CSS `details::details-content` + `interpolate-size: allow-keywords` on `details`; browsers without it just open at once.
- **Theme / light-dark / language:** `crossfade()` in motion.ts (View Transitions + `flushSync`).
- **Lists:** `MotionList` (ui.tsx) gives Budget categories, Accounts, Savings goals and Loans people the Expenses row motion; rows need `data-motion-key`.

## Theme gradients on the Home band (4.1.1, owner picked "all six", 2026-12-06)
- Each theme's `.home-band` is a two-hue gradient from its story plus a soft corner light (Racing Green → petrol teal, Denim indigo → washed blue, Sea Glass deep teal → sea green, Aubergine plum → wine, Stone slate → tempered blue, Espresso roast → caramel). The band stays the one rich element: no gradients on cards, buttons or the page. White text keeps ≥4.5:1 at the lightest corner. Light mode uses the same band (Aubergine has its own light rule without the fade into the page).

## More tab and the screens inside it: grouped rows (owner, 2026-12-06)
- Owner: "the more tab feels too cluttered", picked **Grouped list** (Impeccable distill), then "do the same" for the screens inside it.
- More = three groups (Your money: Accounts, Savings, Loans, Planned, Reports · People: Friends, Groups · App: Settings, What's new, Admin). Rows are `.more-rows` > `.more-row`: a plain 20px icon in `--text2`, the label, a live value on the trailing side (balance, count, version), and a waiting count as a small accent badge (full sentence in `.sr-only`). No coloured icon tiles and no subtitle that only describes the screen.
- Settings menu and the Groups list use the same rows. Settings keeps its subtitles (they are how people find App lock etc.). A group row shows balance · members on one line.
- Empty screens show one empty state: Loans hides its zero hero and the History section when that side has nothing; Planned hides its hint when nothing is planned.
- `.more-list` stays as the More wrapper (E2E helpers find links inside it); don't use the old `.more-item` cards for new menus. Accounts keeps the app-wide `.list` pattern on purpose (same as Expenses).

## No budget is not over budget (3.6.9, owner 2026-12-01)
- A spending category with planned = 0 never alerts and is never red: 
owNoPlan shows "X spent" and "Set a budget". Only categories with a budget count in alerts, the Budget badge and notifications.
- Category tones must stay distinguishable side by side (the Reports ring): no two neighbouring hues in one theme's THEME_TONES list.
- Stone has no texture (owner removed the brushed grain).

## Profile pictures (owner, 2026-12-03)
- Owner's choices: seen by **you, accepted friends and people you share a group with** (not strangers; pending friend requests and group invitations don't see it yet); framed with **drag and zoom** in a round frame; set from the **Settings account card** only (tap the circle; no Home header picture).
- The crop is drawn into a 384×384 square in the app (`ProfilePhoto.tsx`, one canvas, pointer events, no library) and sent as WebP (JPEG where the browser can't make WebP). Server cap 400 KB, photos only (sniffed bytes; no PDF), one per account, own limit of 20 changes per 15 min.
- `GET /users/:id/avatar` answers 404 both for "no picture" and "not allowed", so a stranger can't tell an account exists. `/api` stays `no-store`; the `?v=` (milliseconds) in the address changes with each picture so the `<img>` reloads.
- A plain `<input type=file>` works in the APK (as for loan proofs), so this is web-only: no APK needed.
- Not in backups or exports (receipts aren't either). Deleted with the account (`ON DELETE CASCADE`).

## Theme signatures (owner: "i want each to feel unique", 2026-12-03)
- Impeccable critique: the six themes were one template recoloured; only hue changed, the materials (bevel, copper, stitch) were too faint to see, and Racing Green and Sea Glass were the same green band.
- Each theme now has its own **shape and band**, in both modes (CSS only, end of `styles.css`, "3.11 theme signatures"; tokens `--radius`, `--row-radius`, `--tile-radius`, `--add-radius`, `--band-radius`):
  - **Racing Green**: same colours, now with **Lacquer** (owner asked for "a bit more luxurious without going overboard" and picked A over B · Coachline (brass pinstripe, ivory band text) and C · Ivory and brass (solid brass +)): the band is polished paint (lighter top, deeper bottom, bright top edge, soft shadow under it), the + has the same polish, dark cards a faint top sheen. No new hue; the base `--band` stays #004225. Theme gradients use `background-image` only, so the band's `background-color` stays the plain colour (the settings E2E checks it).
  - **Aubergine Ink**: tight corners (14/12), flat cards with a violet hairline and no shadow; in dark mode the band is ink that fades into the black page (no bottom edge).
  - **Stone**: machined, small corners (10/8), square-ish chips, tabs and segments, a bevelled metal band, even-width figures.
  - **Espresso**: round (24/20, circle tiles and a round +), a crema glow at the top-left of the band, a copper rim along its edge.
  - **Denim**: patch corners (16/14), the thread seam also on the band, the + and the selected chip.
  - **Sea Glass**: pebble tiles and + (no two corners alike), big soft corners (26/22), a bluer band with light catching its top-right corner.
- Band text measured from pixels: worst 4.75:1 (Sea Glass's light spot, where no text sits), every text spot >= 5.86:1. Keep the crema glow at 0.2 or lower: it sits behind "Your budget left".
- Layout, type sizes, spacing and motion stay shared across themes.
- Type weights (unslop, owner, 2026-12-03): headings 700, weight 800 only for money figures, avatars and count badges. No uppercase tracked labels. The owner chose to keep the Home greeting ("Good afternoon, name") and full stops on one-line captions; don't re-propose removing them.
- Gotcha (polish pass, 2026-12-03): never set `background:` (the shorthand) on `.input` or the band in a later rule; use `background-color` / `background-image`. The shorthand silently wiped every dropdown's chevron and, on the band, the colour the settings E2E checks.

## Planned expenses and the phone calendar (3.11.0, owner 2026-12-04)
- Owner: "link the app to a calendar for the user to add a transaction in the future and the app to ask them on that day how they spent".
- Owner's choices: **only the phone's calendar** (no calendar view in Masrofy); on the day **a card in the app + an Android notification**; the card looks **like due bills**; upcoming plans live under **More → Planned**; the Add expense sheet has a **Spent | Plan tab** (a later date picked under Spent switches to Plan by itself).
- Masrofy stores the plan itself (`planned_expenses`, migration 029, `server/src/planned.ts`): a plan is not an expense and doesn't touch the budget until it is answered. Add (with the real amount) makes an expense dated the plan's day; Didn't happen marks it skipped. Claim pattern like recurring (`UPDATE … WHERE status='planned' AND due_date <= today RETURNING`), a second answer gets 409. Due plans come in `/state` as `plannedDue` (60 days back). Cap 200 open plans. Open plans are in backups.
- Phone calendar = `Intent.ACTION_INSERT` on `CalendarContract.Events` (`BudgetNative.addCalendarEvent`): **no permission, no dependency, Masrofy never reads the calendar**. The user taps Save in their own calendar app. Trade-off: Masrofy can't move or delete the event later, so the app tells the user to do it there. Only shown when the installed APK has versionCode ≥ 20 (`CALENDAR_VERSION_CODE`).
- Notification: 09:00 on the plan's day, id `2_000_000 + id % 1_000_000`, ids kept in localStorage `bm-planned-notes:<uid>`; no amount in the text while App lock is on. Switch in Settings → Reminders (on by default).
## Bottom bar: sliding highlight (owner, 2026-12-04)
- Owner: "polish the tabs and make it look smoother"; picked **the bottom bar** (not the in-screen switches) and **Sliding highlight** over a springy slide or a fade.
- One `.tab-glider` in the bar glides to the active tab's icon (0.28 s, `cubic-bezier(.22,.8,.24,1)`); the icon does a small settle (0.32 s). `useTabGlider` in `App.tsx` measures the real icon (ResizeObserver), so RTL, rotation and the language switch need nothing extra; it is placed from inside the bar's 1px top border (`clientTop`). First placement jumps, later ones glide. Reduced motion: no glide, no settle.
- The per-tab background stays only as the fallback before the glider is placed (`.has-glider` turns it off). Theme corner overrides must cover `.tab-glider` too (Stone: 8px).
- `/planned` is in `MORE_PATHS`, so More stays lit on the Planned page.
## App motion: pages, charts, sheets, rows (owner, 2026-12-04)
- Owner: "animate some stuff to make the app look pro"; picked all four: **page switches, charts drawing in, sheets closing smoothly, list rows arriving/leaving**, and **"Quiet and quick"** (0.15–0.3 s, charts 0.6 s) over "a bit more noticeable".
- Helpers in `web/src/motion.ts` (no new dependency: Web Animations API + CSS). One arrival curve `cubic-bezier(.16,1,.3,1)`; exits use `cubic-bezier(.4,0,1,1)` and are faster than entrances.
- Page switch (`usePageEnter` on `<main>`): opacity + a 6px rise on `top`, 220 ms, not on first load. **Not a transform**: a transform on `<main>` would make the page's fixed `.fab` move with the page. The app uses `BrowserRouter`, so React Router's `viewTransition` isn't available.
- Sheets/dialogs (`useLeaveLayer` in `Overlays.tsx`): React removes the layer at once; its detached DOM is put back for 180 ms (inert, aria-hidden, `pointer-events: none`, class `is-leaving` stops the entrance replaying), the sheet slides down solid and only the dim fades; a centred dialog shrinks to .97 and fades. Removed after the animation, or 1 s at the latest.
- Charts (CSS only, in `charts.tsx` + the "3.12.0 motion" block at the end of `styles.css`): donut sweeps from the top through an SVG mask (`pathLength=1`), SVG bars and Home's week bars grow from the base, `.bar-fill` grows by `clip-path` (mirrored in Arabic), the savings line draws. Once per mount, no fill-mode, so nothing stays clipped.
- Rows (`useListMotion`, Expenses list only; rows/day headings carry `data-motion-key`): new rows slide in with a 1.2 s soft glow, removed rows fade out underneath in 80 ms (a leaving sheet's ghost must not keep `aria-modal="true"`: pull-to-refresh and the Android back button treat that as "a sheet is open"; fixed in 3.12.1) (longer left a sliver) while the rest glide (FLIP). Skipped when the list itself changes (filters, month, search, or React Query's placeholder list: the key includes `isPlaceholderData`) or more than 4 rows change.
- Reduced motion: page and sheet exit only fade; charts, rows and the bar's glide don't move (the global reduced-motion CSS rule covers the keyframes; the JS helpers check `reducedMotion()`).
## Accounts and Year in review (4.0.0, owner 2026-12-06)
- Owner picked "Accounts + Year review" for 4.0.0 and chose: monthly income **lands in an account picked on the budget** (Budget → Income & plans, "Income lands in"; first bank account suggested); balances **start from today** (the user types today's balance; entries dated before the account's start date never count); Year in review as **tap-through cards**; it opens by itself **only in January** (once per device, for the year that ended), and any time from Reports.
- Released as 4.0.0 (owner's number): web first, then an APK the same day at the owner's request (versionCode 22, tag `android-v4.0.0`), though nothing native changed.
- Balance = `start_balance` + signed movements naming the account, from `start_date` to today (future-dated ones wait). Signs: expense −, extra income +, monthly income + on the budget month's first day, saving deposit −, withdrawal +, borrowed +, paid back −, lent −, paid me back +, transfers −/+, corrections ±. The budget maths ignores accounts.
- **Group shares and settlements have no account in 4.0** (left out on purpose). A split expense's linked loan row takes the expense's account, so the whole bill leaves it. A friend loan marked "sent" has no account until edited.
- `ensureAccountMonths` creates a month_budgets row for every month since the oldest active account started, so a month the app wasn't opened in still pays its income in.
- Older clients: an update without `accountId` keeps the stored account (`CASE WHEN … THEN … ELSE account_id END`); `null` clears it. The budget PUT only touches `income_account_id` when `incomeAccountId` is sent.
- Delete only when nothing points at the account (409 `in_use`, the app then offers Archive). Archived accounts leave the total, the pickers and `/state` but keep their history. Caps: 20 accounts, 20,000 transfers, 5,000 corrections.
- Account balances are allowed to go below zero (`parseSignedMoney` in `money.ts`; an overdrawn card).
- Year in review: "best/toughest month" compares only months that have ended (the month in progress is left out) and that had a budget and something in them; "left" is the same as the month wrap-up (income − spent − saved − repaid). The January open waits until December's wrap-up was decided, then shows on Home (at the latest on the next visit there) and is skipped when fewer than 2 months had data.
- No new dependency.

## Select several, leftover to savings (4.1.4, owner picked them, 2026-12-06)
- Select mode in Expenses: long-press a row (480 ms, touch only, cancelled by moving) or the Select button. While selecting, swipes are off and a tap ticks the row. A new filter clears the selection.
- Bulk endpoints take at most 300 ids (the list's own limit) and only touch the caller's rows; they count once against the per-account write limit. Deleted rows go to the trash one by one, so the existing `/undo/:id` brings each back. Move answers with each row's old category so Undo can put them back.
- Leftover to savings is dated the **last day of the month that ended**, so it counts as saved there and this month's numbers don't move. No account is set on it (it moves no account balance). Only goals still short of their target are offered; none, no offer.
- My first QOL list repeated existing features (copy last month, money per day, log again). Check the code before proposing ideas.

## Four look ideas (4.1.4, owner: "All four", 2026-12-07)
- **Number pad** (`MoneyInput` in `components/ui.tsx`): only for `calc` amount fields on touch devices (`pointer: coarse`, read once). The field gets `inputMode="none"` so the phone keyboard stays shut. The pad is `position: fixed` but rendered inside the form (no portal), so form-scoped tests still find its keys; op keys keep the names Plus/Minus/Times/Divided by. Its big button copies the form's own submit (its accessible name is exactly the submit's text, so `exact: true` lookups still match) and calls `form.requestSubmit`; while open, the form gets `.numpad-open` (the real submit is `visibility: hidden`, the form gets bottom room to scroll). Desktop/mouse keeps the small + − × ÷ row.
- **Category colours** now mean theme tones: the saved keys (green, gold, red, blue, purple, teal, pink, gray) are unchanged (the server still validates them), each maps to a place in `THEME_TONES`; gray shares the last tone and is no longer offered. Old categories keep their key and simply follow the theme.
- **Empty expense list** draws all six theme scenes in one SVG; CSS shows the one matching `data-look`, so a theme switch needs no re-render.
- **Spending vs savings chart**: spent bars are neutral (`--text` at 26%), only saved uses the accent; two dashed guide lines (max, half) with compact amounts; the current month bold with a dot; the biggest saving labelled.

## Goal dates, repeating payments, wishlist (4.1.5, owner picked them, 2026-12-07)
- **Goal date:** `goals.target_date` (nullable). `goalByDate` (web/src/domain/calc.ts) counts budget months from the current one up to the month of the day *before* the date, and rounds the monthly amount up to whole units. Past the date it says "{date} has passed, {amount} still to go". When a goal has a date, its own "Planned per month" still wins; otherwise the date's amount feeds the plan.
- **Repeating payments rule** (`server/src/repeats.ts`): same description (trimmed, spaces collapsed, lower-cased = the "pattern"), in at least 3 different months of the last 4 budget months (from the 1st of 3 months back), at most one extra, amounts within 15%, the last one within 45 days. Expenses already made by a recurring rule are left out, and so is any pattern that already has a rule or was dismissed. Top 5 by amount. "Not recurring" stores the pattern in `recurring_dismissals` (limit 500); it is in backups and reset.
- **Wishlist** (`wishes` table, limit 200): "can I afford it" uses this month's "budget left" (`summary.moneyLeft`) only when the viewed month is the current one; the months to save use the monthly saving plan (no months shown when there is no plan). The think-it-over wait (none / 1 day / 3 days / 1 week, default 3 days) hides "Bought it" until it ends. Bought it opens Add expense filled in and deletes the wish only after the expense saves. Save for it creates a goal with the price as target and deletes the wish.
- The Recurring chip keeps the accessible name "Recurring expenses"; the dot is decoration (E2E relies on the name).
## UI rework and clear-glass Sea Glass (4.2.0, owner 2026-12-07)
- Owner approved the before/after mockups for all six themes (artifact "Masrofy UI rework"), then picked **"A · Clear glass"** for Sea Glass over **"B · Frosted sea glass"** (milky panes with an SVG grain). B was dropped from the CSS; don't bring it back without asking.
- Sea Glass glass: thin dark panes (22% fill, white 32% in light), `blur(22px) saturate(170%)`, a bright top rim, over a fixed `body::before` of three soft sea-light pools. All of it sits inside `@supports (backdrop-filter)`; without it Sea Glass keeps its solid cards (the older 3.10 "Glass bar" values stay as that fallback).
- Never put `backdrop-filter` on `.sheet` or `.dialog`: it makes them the containing block for `position: fixed` children (the number pad). They get the glass colours and rim without blur.
- Light-mode Sea Glass band stays a dark teal (about 85-90% opaque) so its white text keeps >= 4.5:1; a paler glass band failed.
- The rework's CSS overrides use `:is(:root[data-look], :root)` and `!important` because theme rules (`:root[data-look] .list`, Stone's `body :not(.switch)`) are strong. Lists are one surface again in every theme; Denim's stitching is on tiles, not cards.
- 4.2.0 ships an APK (owner asked): `mobile/version.json` versionCode 24 / versionName 4.2.0, no native code change.

## Sea frost and Aubergine "Night reading" (4.2.1, owner 2026-12-07)
- Sea Glass: the owner changed their mind after 4.2.0 ("yk what make it frosty glass", then "use sea frost"). Every glass surface is now **"Sea frost"**: a milky fill (17% mint in dark, 68% white in light), `blur(32px) saturate(110%)`, an SVG feTurbulence grain, a 1.5px rim. Clear glass (4.2.0) is retired; the other two frosted trials were dropped. Still no `backdrop-filter` on `.sheet`/`.dialog`.
- Aubergine Ink: after an Impeccable critique (near-black halation 17:1, cards that disappear on the page, glare from pure white), the owner picked **"3 · Night reading"** out of three options. No true black and no pure white: page `#121016`, cards `#1a1720`, dimmed text and +, tones as tinted ink. Light mode is a lilac-grey `#e7e3ec` page. Values live in the "Aubergine Ink, 4.2.1" block at the end of `styles.css` (it overrides the earlier Aubergine tokens); the status-bar colours in `THEME_INFO` match.
- Owner also said yes to: the dark band fades into the page at the top too; Reports changes use plain `--text2` with their sign instead of the accent. That goes through a theme variable `--change-good` (fallback: the accent), so other themes are unchanged.
- 4.2.1 is web-only (no APK): `mobile/version.json` stays versionCode 24 / 4.2.0.
## Statement import and payment alerts (5.0.0, owner 2026-12-07)
- **6.1.0 (owner: "Yes, remove them", 2026-12-24): payment alerts are GONE.** A user's phone refused the download: "App blocked to protect your device" (Google Play Protect). Google's developer page names what triggers it for an app downloaded from a browser, chat app or file manager: `RECEIVE_SMS`, `READ_SMS`, a notification listener, or an accessibility service, just by being in the manifest. **Never declare any of those four again** (nor add a library that does: check the built APK's merged manifest). The points about alerts below are history.
  - An app from versionCode 25 to 33 still listens until it is updated, so the web tells it to stop and wipe (`stopPaymentAlerts`); the new APK deletes `budget_capture` and the "Payments found" channel on start. Found payments nobody had added yet are lost, on purpose.
  - The server still takes `learn` (an expense waiting on an offline phone may carry it) and keeps `/categorize` (the typed entry and imports use it).
  - An idea for later that needs none of the four: share or paste a bank message into the app. The old text reader is in git (`web/src/domain/alerts.ts` before 6.1.0).
- Owner asked about connecting InstaPay, Vodafone Cash and banks: none has a public API and Egypt has no personal open banking, so Masrofy **listens** instead (owner: "plan everything", then "and this will be 5.0.0": one release, new APK versionCode 25, overriding the usual middle-number rule).
- **Statement import** (`/import`, from Settings → Your data): CSV or .xlsx read in the browser, never uploaded. The XLSX reader (`web/src/domain/xlsxRead.ts`) uses the zip central directory + `DecompressionStream('deflate-raw')` + regex XML (vitest runs in node, no DOMParser): **no new dependency**. Old `.xls` and PDF statements are out of scope. Each row gets `import_key` (FNV double hash of date|amount|kind|description|occurrence), unique per user, so the same file twice adds nothing. Preview statuses: new / imported / maybe (same date + amount, no key). One transaction per import, `import_batches` for undo. Body limit 1 MB and 30/hour for `/imports*` only.
- **Category memory**: `merchant_rules` (limit 2000; in backup, restore and reset). Learned when an expense is saved with `learn: true` (imports and found payments only). `POST /categorize`: exact rule, then the latest category for the same description, then the longest rule contained in the text.
- **Payment alerts (Android only, owner's choices):** SMS = **RECEIVE_SMS only** (new messages; never READ_SMS, never the inbox). Confirming = **always ask**: every payment is a draft; nothing is saved on its own. Alerts = a phone notification per payment found, **amounts hidden while App lock is on**.
- Privacy: only apps and senders the user picked are kept; everything else is dropped before it is stored. Raw text stays on the phone (SharedPreferences `budget_capture`, already excluded from Android backups), max 200 items / 30 days, never sent to the server or into backups. For the app picker the listener records **package names only** (last 24 h), never their text.
- Parsing lives in the **web** app (`domain/alerts.ts`), so bank formats can be fixed with a web-only update; the Java only filters and stores. `\b` does not see Arabic letters in JS regex: Arabic keywords need `(?:^|\s)` before and `(?=\s|$)` after.
- Drafts merge when the amount, currency and direction match within 10 minutes from **different** sources (two equal payments from one source stay two). A found expense is saved with `clientId` = the draft key (one expense per payment) and `noMerge`.
- Sources and the on/off switch are per phone in `bm-capture:<uid>`. The feature check is `canCapturePayments()` (versionCode >= 25); the Settings area "Payment alerts" only shows in the app.
- Waiting for the owner: real (anonymised) alert texts from InstaPay, Vodafone Cash and their banks, and one statement file, to turn into test fixtures. Until then the general parser is used.
## First-run setup rework (5.0.1, owner 2026-12-07)
- The tutorial is a full-screen setup now, not a card over Home: payday, income, PIN (optional, kept from 2.1.3), first expense. Welcome and "Where things are" were dropped.
- A live preview (the Home band in miniature) shows the daily amount as income is typed: today's money left moved by (typed income - saved income), then `dailyAllowance`.
- The dialog is named "Welcome to Masrofy" (E2E `signUp` waits for it); the step title is its description.
- Owner did not pick from the options (format, steps, look, ending); the recommended set was built and shown as before/after.
## Going-out days (owner 2026-12-07, after "why does it count every single day")
- `users.spend_days` is a weekday bit mask (bit 0 = Sunday … bit 6 = Saturday), default 127 = every day, so nobody's number changes until they pick days.
- The daily amount = money left ÷ going-out days left (today included). On a day off Home says "Day off" with the amount for the going-out days to come; spending that day still comes off the total.
- If no going-out day is left in the month, every calendar day counts again (never divide by 0).
- "Day N of M" and the time marker on the bar still use calendar days (`calendarDays`).
- Picker order is Saturday first, like Reports' weekday chart. Arabic uses short names (`أحد`, `اتنين`…) because full names don't fit seven buttons on a phone.
- The widget gets the same numbers from the web layer, so this is web-only (no new APK).
- Wording (owner 2026-12-07): "Days you go out" read like going out with friends, so the setting is **"Your days off"**: you tap the days you're off (highlighted), Home says "Day off … a day on your other days". Storage is unchanged (`spend_days` = days that are NOT off).
## Sea Glass becomes Cobalt (owner 2026-12-09, after "5 reworks for seaglass")
- Owner saw five reworks on the real app (artifact "Sea Glass reworks": Clear water, Smooth frost, Sand and shards, Cobalt, Shoreline) and picked **"D · Cobalt"**: the rare blue piece of sea glass. Ink-blue page `#060c16`, cards `#0c1524`, a cobalt band `#173576 → #1b4590 → #1f6390` with light in its top-right corner, aqua `#9ad6ea` as the one accent (light mode: `#1b4590`). The theme keeps its name, id `sea-glass` and its pebble shapes.
- The 4.2.x frosted glass ("Sea frost": blur, grain, sea-light pools, glass bar) is **retired** and its CSS deleted: Cobalt uses clear panes (fill + one bright top edge) through the normal theme tokens. Don't bring frost back without asking.
- Band text measured from pixels: >= 4.56:1 wherever text sits; the light-catching top-right corner (4.19:1 for `--on-band-2`) has no text.
- The first tone is aqua `#9ad6ea` (was mint) in both `THEME_TONES` and the CSS tokens.
- The loading tile (`--mark-band`/`--mark-soft`) and the Android launcher icon stay teal: the icon is native, so both change together with the next APK (`mobile/scripts/theme-icons.mjs`).
- Cobalt is the closest of the six themes to Denim (both blue). Denim is faded indigo with stitching; Cobalt is cooler and brighter.

## Visual fixes 5.0.7 (2026-12-09)
- Signed amounts ("+250", "−250") go through `fmtMoney(minor, cur, sign)` / `fmt(minor, sign)`. Never write the sign outside the formatted string: on Arabic pages the amount is a bidi isolate, and a sign outside it lands on the far side of "ج.م".
- Chart labels in the LTR SVG charts that contain Arabic text go in an RLI isolate, or "2k" splits around the word.
- The bottom bar is solid (`--nav-bg` painted over `--bg`); the 96% alpha was showing the page faintly.
- Small-phone rules (≤380px) at the end of styles.css: smaller row badge/amount/bin, Change email under the name.
## Denim becomes black denim + khaki; Espresso removed (5.0.7, 2026-12-09)
- Owner: "now denim looks like sea glass" (after Cobalt). Picked N1 of a black denim + khaki round built after checking every theme.
- Denim = blue-black screens, khaki canvas band (#c4ad7f) with black ink: the only light band of all the themes. Dark mode buttons are ecru (#ece3cf), not tan, because tan read as Espresso; light mode buttons are black.
- Owner: "remove espresso from everywhere". Migration 034 moves its accounts to Denim and drops it from the CHECK; `espresso` is a retired theme (web `RETIRED_THEMES`, server `RETIRED_THEMES`, `theme-init.js`) so old devices and backups land on Denim. The old `coffee` accent maps to Denim too.
- Android still has the Espresso launcher icon alias and the indigo Denim icon (`mobile/`): remove/redo them with the next APK (native change).
## Sea Glass becomes Cobalt, cobalt and cadmium (5.0.8, 2026-12-09)
- Owner: "we change sea glass into cobalt, i also want new ideas for it"; picked "Cobalt and cadmium" of four (Porcelain, Cobalt and cadmium, Cobalt glass, Cobalt and steel).
- Shown name is now Cobalt; the id stays `sea-glass` (no migration, saved settings and backups unchanged).
- Pure cobalt band #0047ab with a warm corner light; cadmium yellow #ffc83d buttons, bars and first tone. The only yellow theme. Light mode keeps yellow buttons with cobalt text accents.
- The APK launcher icon and loading tile (`--mark-band`) change with the next APK.

## 5.1.0 APK: new theme icons (2026-12-09)
- Owner: "build the next APK with the new icons". versionCode 26 / 5.1.0 (new APK, middle number).
- Launcher icons: Denim = khaki wallet (#c4ad7f) on black denim (#11141a); Cobalt (`sea_glass`) = cadmium wallet (#ffc83d) on cobalt (#0047ab). The web loading tile (`--mark-band`/`--mark-soft`) uses the same colours.
- Espresso's alias `.IconEspresso` is retired like Velvet: kept in the manifest with the Racing Green icon, always switched off (`AppIcon.RETIRED`); its mipmaps are deleted.

## Cobalt becomes ink with tide lines (5.2.0, 2026-12-10)
- Owner: "/impeccable check cobalt and make it unique, i want 5 ideas"; rejected round one (blue objects: ledger, ticket, enamel, pool, notebook) as "non of them feel like they are Cobalt"; round two from the material (pigment, glaze, stained glass, cobalt bloom, brushstroke) and round three (bottle glass, underglaze, raw metal, watercolour, ink with sheen); asked to refine Ink with sheen and picked **Tide lines**.
- Cobalt = deep cobalt ink band (radial #0a3a9e → #041d5a) with thin copper tide lines (inline SVG through two corners), copper accent #e3a07a (light: #b4603a buttons, cobalt text accents), copper-sheen +, faint copper edge on tiles. Sea Glass's pebble shapes removed (14/12px corners, round +).
- Rule learned: for this owner a theme must come from the thing its name is (the material), not an object that happens to be that colour.
- Launcher icon (5.2.0 APK): copper wallet #e3a07a on an ink radial (#0a3a9e → #041d5a) with three copper tide lines; on the 108dp adaptive layer the lines are drawn inside the visible middle (`bg(s, adaptive)` in `theme-icons.mjs`). Web loading tile `--mark-band`/`--mark-soft` = #062a7a / #e3a07a.

## Every theme gets a band signature (next web update, 2026-12-10, not committed yet)
- Owner, about Cobalt's copper tide lines: "i want all themes to have something like that yet unique to the own theme". Each Home band now carries one small mark in its theme's second colour, drawn as an inline SVG background layer (no new files, no dependency):
  - Racing Green: a sage (#a9cdb4) coachline pair sweeping up through the bottom-right corner (pinstripe on a racing car's flank).
  - Aubergine Ink: a lavender (#b79fd6) nib stroke in the top corner that reads as a crescent moon, with two ink flicks (fixed 92px, --band-mark).
  - Stone: a safety-orange ruler (ticks every 10px, long every 50) along the top-right corner, like a marked-up site plan.
  - Denim: the back-pocket arc, a dashed double gull-wing stitch in indigo (#22346e) at the bottom-right inside the seam.
  - Cobalt: unchanged (copper tide lines).
- Marks stay in corners away from the text, at low opacity; in Arabic they move to the left (mirrored where they have a direction), rules at the end of styles.css.
- Owner then asked for all four marks to be **more visible** (closer to how Cobalt's tide lines read): stronger opacity (about .7 to .95), thicker strokes and larger sizes; still clear of the text in English and Arabic.
- Then the owner changed the colours (same shapes): Racing Green coach gold #d9b45a, Aubergine rose wine #d678aa, Stone chalk white #e8e2d8 (orange stays on the bar), Denim copper thread #b5652a. The colour lines above are superseded.
- Final round (owner: new shapes, moved, bigger and bolder; colours kept): Racing Green = gold double roundel off the top-right corner; Aubergine = rose-wine pen flourish (heavy stroke to hairline loop, two drops) bottom-right; Stone = chalk-white set square with scale ticks bottom-right (a crosshair was tried and dropped: it read as a gun sight); Denim = copper watch pocket with two rivets top-right. Shapes above this line are superseded. Arabic: all move to the left (flourish mirrored).
- Next round (owner: different shapes for Racing Green, Aubergine, Stone; Denim's pocket kept): Racing Green = gold chequered-flag corner top-right fading out; Aubergine = rose-wine fountain-pen nib bottom-right; Stone = chalk-white spirit level bottom-right. These replace the roundel, flourish and set square.
## Every band gets Cobalt's tide lines; the stone theme becomes Crimson (2026-12-11, released as 5.3.0 / versionCode 28)
- Owner, after several rounds of corner marks: "make them all like cobalt but with their own secondary colors". Every Home band now carries Cobalt's tide-line SVG (same five lines through the top-right and bottom-left corners, stretched to the band) in its own colour, plus a faint inset edge in that colour: Racing Green sage #b4d6bf, Aubergine lavender #c7b2e3, Denim black denim #1b2130 on the khaki, Crimson rose pink #f4a6b8, Cobalt copper (unchanged). The corner marks (roundel, nib, ruler, pocket, etc.) are all gone, and so are their Arabic left-side rules: like Cobalt, the lines are the same in both directions.
- Owner: "change [the stone theme] and everything about it to deep-red roses and name it crimson", then "get rid of the id too, I want nothing to be remembered as [it]". **Crimson** (id crimson): screens #12070a / #1c0d11 / #261218 dark, #f9f2f3 / #fff / #f1e3e6 light; band #7a0f24 (radial #a3183a → #4f0816) with rose-pink tide lines; accent rose pink #ec8fa5 / text #f4a6b8 on #2a0610 in dark, crimson #9b1230 buttons with white text and #8c0f2a text accents in light; petal-round corners (18/14/16, round +). All text >= 4.5:1 (checked). Tones: rose, leaf green, lavender, sand, sky, coral, blush. Empty-list picture: a rose next to the receipt. Launcher icon: rose-pink wallet on the crimson radial with rose tide lines (	heme-icons.mjs key crimson, ONLY=crimson renders one theme). Loading tile #7a0f24 / #f4a6b8.
- The old id is removed everywhere the owner can see or the code keeps (web, server, Android alias .IconCrimson, mipmaps, README). Owner chose **no** hidden mapping: migration 035 moves every account on a theme not in the list to Crimson without naming the old id; old backups or saved device settings with the old id fall back to the default. Applied migrations 021–034 still contain the old id (append-only rule, they can't change). The old Android launcher alias is removed instead of retired, so AppIcon.ensureLauncher (called in AppActivity.onCreate) switches the default entry back on if an update left no launcher entry enabled.
- Old What's new notes that named the old theme now say "the theme now called Crimson" (owner's pick). Dev docs call it "the stone theme".
- Needs a new APK (launcher alias and icon changed): next version is a middle-number bump.
- 5.3.1 (web-only, owner): the faint inset square on the quick-action and More icon tiles, first only in Crimson and Cobalt, is now on every theme in its own second colour (Racing Green sage, Aubergine lavender, Denim khaki).

## Saffron replaces Aubergine Ink; no squares on the quick-action icons (2026-12-11, released as 5.4.0 / versionCode 29)
- Owner asked for ten colour ideas to replace Aubergine Ink, saw them on real Home screens (artifact "A new theme in place of Aubergine Ink"), with an overlap check against the themes that stay (deltaE on band, accent and line colours; Terracotta, Coral, Bronze, Verdigris, Turquoise were dropped as too close to Cobalt's copper, Denim's khaki or Racing Green's teal), and picked **Saffron**.
- **Saffron** (id `saffron`, Arabic زعفران): screens #120b04 / #1c1208 / #261909 dark, #faf5ec / #fff / #f2e7d4 light; band #7f4405 (radial #9a5308 → #552d03) with golden tide lines #ffcf5c; gold #ffcf5c accent and + (gradient #ffd978 → #f2b43a) on #2a1a00 in dark, saffron-brown #7d4305 buttons with white text in light. Corners 20/14/18, + 18, band 26. All text >= 4.5:1 (band's second line 4.77). Tones: gold, leaf, lavender, sand, sky, blush, wheat. Empty list: a saffron crocus with three stamens beside the receipt. Launcher icon: golden wallet on the saffron radial with tide lines; loading tile #7f4405 / #ffcf5c. Aubergine's "Night reading" overrides and its calmer Reports colour (`--change-good`) went with it.
- Unlike the stone theme, the owner did not ask to erase Aubergine: `aubergine` maps to `saffron` (RETIRED_THEMES in web and server, theme-init.js) so old backups and devices land on Saffron; migration 036 moves accounts on any unlisted theme to Saffron; the Android `.IconAubergine` alias is retired (Racing Green icon, only switched off) and `.IconSaffron` added. Old What's new entries keep the name Aubergine Ink (history).
- Owner: no square around the quick-action icons (Expense, Income, Save, Pay back) on any theme; the More page icons keep their faint edge in each theme's colour.
- Needs a new APK (launcher alias + icon): middle-number bump.

## A second colour for every theme (2026-12-11, 5.5.0, new APK, released 2026-12-11)
- Owner asked for a second colour unique to each theme, picked from options checked for overlap (deltaE) against every theme's colours: **Racing Green steel** #a7b9d4 (light #34465e), **Saffron thread red** #ff6a3d (#b0300c), **Crimson rose leaf** #8ae69b (#1b6b34), **Denim indigo** #6f86ff (#2f3cb0; the band, being light khaki, takes #2f3cb0), **Cobalt copper-gold** #d9a046 (#7a5208; owner: deeper than brass/champagne, then a copper-gold mix with a brass note, a bit brighter; copper stays the main colour).
- Tokens `--sec` (text/icon use, per light/dark) and `--sec-band` (drawn on the band), at the end of styles.css. The second colour draws the band's tide lines, the quick-action icons, the band's progress bar, the past days of the week chart, the active-tab pill and the app icon's stripes. The main colour keeps the + button, links and key numbers. All >= 4.5:1 as text; Cobalt's copper-gold is 3.6:1 on the band (a graphic, 3:1 needed).
- Owner: stripes "a bit thicker so the colors look visible but not huge": band tide lines 2.6/2/1.6/2.4/1.6 px (were 1.6/1.2/1/1.4/1) with higher opacity; icon lines about 1.6x.
- The launcher-icon script now also renders Racing Green as `default` into the app's own ic_launcher files (adaptive background is now a mipmap with the lines).

## Visibility audit (2026-12-12, 5.5.1 + 5.5.2 released)
- Owner asked to check visibility everywhere. Measured every text and icon on 21 pages × 5 themes × dark/light (+ Arabic on the main pages); text on the Home band was measured from real pixels (the band is a gradient, so stop colours lie).
- Rule now: **any bar a chart needs you to read is at least 3:1 against its card** (WCAG 1.4.11). Quiet bars use `--bar-quiet` (text at 40% dark / 50% light); Home's past week days use the second colour at 66% (was 38%). Never use `--card2` for a data bar (it is about 1.1:1); it stays fine for empty tracks.
- `--on-band-2`: Racing Green #d6e4da, Denim #33322c (the band's lightest corner sits under "Your budget left").
- Flagged but fine: swipe Edit/Delete (hidden until swiped; 4.9:1+ when shown), chart labels at 9px (readable at phone size).
- 5.5.2 (owner: the greyed-out Export on Expenses was hard to see): a control that can't do anything is hidden, not shown disabled. Export only appears when the list has expenses. The audit skips disabled controls on purpose, so check those by eye.

## Over budget on the band (2026-12-13, 5.5.3, web-only, released)
- Owner: "check the in the red". Over-budget text and bar on the Home band use `--band-over`, one per theme, checked from real pixels on the band's lightest corner: Racing Green coral #ffb4a8, Crimson **lemon #fff07a** (owner's pick from options; red on a red band reads as one more pink), Saffron: **deep-red chip** (owner's pick; deep red text was 1:1 on its band, so the number and daily line keep the light band text, a #8b1a12 "Over budget" chip with a #ffd9d3 edge shows by the label (`.over-chip`, Saffron only) and the bar is #ffd9d3), Denim **#64100a** (its band is light; the old salmon was 1:1), Cobalt keeps #ff9c8f. A new theme needs its own `--band-over`.
- Light `--amber` is #7a4f00 (was #8a5a00, 4.0:1 on the pink alert card).
- Known small one: in the over-budget layout a Crimson tide line crosses "How this adds up" (3.6:1 at that spot); fine in the normal layout.

## Pace tick labelled (2026-12-13, 5.5.4, web-only)
- Owner asked "what is this white line?" about the Home bar tick (share of the month still to come, 4.2.0). Owner chose to label it, not remove it: "Today" over the tick (`.pace-today`, slides by `--tl` so it never runs past the bar's ends; RTL flips the slide) and "Day N of M · On track / Spending fast" (5.5.5: money left share >= month left *after today* = on track; counting today made any spend on day 1 read "Spending fast"). The label uses `transform` (the standalone `translate` property needs Chrome 104+). Hidden when over budget, like the tick.

## Silent updates (2026-12-13, 5.5.4, web-only)
- Owner: the "A new version is ready / Reload" bar "makes the app look cheap"; updates must happen in the background, not visible. `UpdateBar` removed. `swUpdate.ts` `maybeApply()` switches (SKIP_WAITING or reload) only when the page is hidden (5.5.5: the first try also reloaded in the first 5 s on screen; a bug review found that could be seen, so it was dropped), and never while an `[role=dialog][aria-modal=true]` is open (a closing sheet keeps its node without aria-modal during the exit animation). A server-newer reload is done at most once per version per tab (`sessionStorage` `bm-auto-reload`) so a stale cache can't loop. Supersedes the 0.6.0 "Reload / Later" notes. The Android-app download offer (`UpdateOffer`) is separate and unchanged.
## Quick add from anywhere, typed entry, themed widgets (2026-12-13, 5.6.0, new APK versionCode 31, released 2026-12-13)
- Owner picked "Quick add + typed entry" from the 5.6 ideas and added "the widgets should change according to the theme".
- **Widgets follow the theme.** The web app reads its own CSS tokens (`--card --mute --text --text2 --accent-text --accent --on-accent --line --amber --red`) for dark *and* light (flips `data-theme` for a moment and back in the same task, nothing paints) and sends them with the widget text as `wDark`/`wLight` (ten `#rrggbb`) plus `wMode` (dark / light / system). `WidgetPalette.java` picks one each time a widget is drawn; "system" follows the phone's dark mode at that moment (a widget only repaints when the app sends new text or Android updates it, so after the phone flips mode it may lag until then). A token that isn't a plain hex (a future theme with a gradient) sends '' and the widgets keep the 3.1.0 dark Racing Green. Card and + are white shapes tinted with `ImageView.setColorFilter` (works on every Android version, keeps the rounded corners); the month ring is a small bitmap drawn in code (a RemoteViews ProgressBar can't be recoloured before Android 12). `theme.ts` fires `bm-theme` after any theme/mode change so the widgets repaint at once.
- **Quick Settings tile** `QuickAddTile` (TileService, opens `budgetme://add-expense`, unlocks first on a locked phone; label = the app-language "add" text from the widget prefs). Android 13+ gets the system "add tile" dialog from Settings → Reminders → "Add a Quick Settings tile"; older Android gets how-to text.
- **"Add expense" notification** `QuickAddNotice`: optional, off by default, a per-phone choice (`bm-quick-note`). Low importance, silent, no amounts, ongoing; re-posted on every app start (texts follow the app language) and after a restart or app update (its own receiver; `RECEIVE_BOOT_COMPLETED` was already declared). Turning it on asks for the notification permission.
- **Typed entry** (`domain/quickEntry.ts`, new expenses only, not with another currency): "250 coffee yesterday" fills Amount, What for, the day (today / yesterday / day before / tomorrow → Plan / weekday = the last one, Arabic words too) and the category: a category name in the words (longest first; "250 food" leaves What for empty), then this month's list and Often used, then `/categorize` (merchant rules + a year of history). Egyptian "غدا" is lunch, so it is not a day word. It only replaces what it filled itself: an amount typed in the Amount field stays. (5.6.0 kept the focus on Amount; 5.6.1 moved it to Type it, see below.)
- No new dependency, no new permission.
- **5.6.0, owner's pick (/impeccable):** Racing Green's second colour changed from steel to **aqua mint** #8fd8e6 (light #135d73, about 7:1 on white), in `--sec`/`--sec-band`, the band's tide lines (styles.css) and the default launcher icon's stripes (`mobile/scripts/theme-icons.mjs`, icons regenerated). A softer mint #9fe3d7 was rejected: too close to the sage main colour. Comparison shots in `.impeccable/mint-blue/`.
- **5.6.1 (owner: "it gets you to type the amount instead of Type it"):** Type it now takes the focus when it is shown (Amount keeps it when editing, copying or with another currency). Under the box, a "Got it:" line shows the amount, what for, the day and the category as they stand in the form ("How much? Add a number" when there's none), and an × clears the box and what it filled. The summary sits outside the Field's `<label>`, so its words can't clash with `getByLabel('Amount' / 'Day' …)` in E2E. The box is `dir="auto"`; its padding is set by the page direction because the × follows the page.

## The tide: the app's own feel (2026-12-23, 5.6.2, web-only)
- Owner asked for "a new feel, like Thndr/Telda", then rejected round 1 as "a telda ripoff" and picked **"The tide"** from three original ideas. Don't bring back the borrowed parts: centred balance pill, round action buttons, sliding sheet, number pad.
- **The theme colour is water**, standing at money left ÷ income. `domain/tide.ts` (pure, unit-tested at every level) places the water, the words and the "Even pace" mark so words never cross the wave; `components/Tide.tsx` draws it. Zero, over budget and no income = no water; over budget the figure is red, outside the water, labelled "over this month". It sways only when the money changes, never on first paint, and not at all with reduced motion.
- `--water` per theme replaces the old Home band pictures (`.home-band`, `--band-over`, the pace bar, `.quick-action` and the Saffron over-chip are gone). `--band`, `--on-band` and `--sec-band` stay.
- **Home order:** water → Income / Save / Pay back strip → what needs doing → recent transactions → the month in numbers (`.month-facts`: spent, day n, how this adds up, forecast) → week → accounts, goals, upcoming, where it went.
- **Lists are a ledger** (`components/Ledger.tsx`): the day in the margin (weekday, or the month when a list spans several), and the category's picked icon as a small coloured mark (`CatMark`), or a dot when it has none. Swipe, select and delete are unchanged.
- **Add expense** shows a short tide with the month as it will be after the expense (your own share when split). Only for new, spent expenses in the month on screen, with an income set; otherwise the old text line says it. The Category dropdown stayed: the prototype's category tabs were not built.
- Contrast measured from pixels in all five themes: small words on the water at least 6.2:1, the large figure at least 3:1 where a wave line crosses it. "Even pace" is 5.6:1 or more on the water itself, down to 3.6:1 (Racing Green) only where a faint line crosses it at low water.
- `E2E_PORT` lets two halves of the E2E suite run side by side (`--shard=1/2`, `--shard=2/2`, each with its own port and `--output`).
- **5.7.0, the waves move** (owner; "using" the Animate UI and delphi-ai `animate` skills: read as guidance, neither installed, no new dependency). `domain/tide.ts` makes one wave that repeats every 420px (`SWELL`, also in the `tide-drift` keyframes: change both together); each line is its own layer sliding by exactly one swell, linear, 16 to 41 s, so there is no seam. Deeper lines are flatter so none ever crosses another (unit-tested). Paused when scrolled away and behind a sheet, off with reduced motion. The sway after a money change runs on top of the drift (Web Animations on `.tide-waves`).
- **5.7.0, six more animations** (owner chose all six from a page of options). No new dependency; all off with reduced motion.
  - **The page waits for the sheet:** `useUncovered` (`components/covered.ts`, the store of open layers) keeps a page's water and hero figures as they were until no sheet or dialog is open, then changes them, so the change is seen. Never use it (or `HeroMoney`, `GoalTank`) inside a sheet: it would not update there.
  - **The drop** (a saved expense falling into Home's water, with rings) was removed in 6.1.1 (owner). Don't bring it back. The water still glides down and the digits still roll.
  - **Rolling digits** (`RollingNumber.tsx`, `domain/roll.ts`): the page's text is always the final amount; passing digits are CSS `attr(data-run)`. `bareNumber` strips the direction marks Arabic amounts carry, else the number mirrors ("023,6").
  - **Goals** are `GoalTank` (Home cards, Savings rows, the goal page). The pastel goal cards and their bar are gone; text sits above the tank, never on the water, so its contrast never depends on the level.
  - **Expense from its row:** `Sheet origin="<data-motion-key>"` + `useOpenFromRow` / `leaveLayer`. Falls back to the normal slide when the row isn't fully on screen or the sheet was pulled down by hand.
  - **Save check:** `SaveButton done`, held 600 ms while the numbers refresh; the "added, Undo" message now comes after the sheet has closed.
  - Fold-outs already slid open where the browser supports it (4.1.2); 5.7.0 adds their lines arriving one by one, on every browser.
- **5.7.1, accounts are required and lead Home** (owner: "make the money in the accounts to be the main number", "forcing ppl to use the accounts feature"; replaces 4.0.0's "optional").
  - The big number is the sum of active accounts, only for the current budget month (balances are today's); another month shows its budget left. The water still stands at the share of the month's income left. Widgets and notifications still show the budget.
  - The setup only shows on the server's own answer (`fresh`), never on a saved copy, and never offline, so expenses can still be logged. Archiving or deleting the last account brings it back.
  - `entryAccount` (new entries, imports, recurring, planned) falls back to the first active account; edits still use `ownAccount`, so an old entry without an account stays without one.
  - Income: `ensureMonth` puts a NEW month's income in the previous month's account if active, else the first bank, else the first account. Months that already started are untouched on purpose: linking them would make today's balances jump.
  - Fixed with it: in Arabic the water slid away from the right edge as the waves drifted (live in 5.7.0). `.tide-water` and `.goal-water` need `will-change: transform`: keep it.
  - Deploy failed twice on the VPS while CI was green: npm skipped lightningcss's Linux part without an error and Docker kept that install layer. The Dockerfile now checks the build tools right after `npm ci`, so a bad download fails there and isn't kept; run `deploy/update.sh` again.
  - Left out: group shares added to the budget and loans created by a friend's entry name no account (who really paid isn't known).
- **6.0.0, Home's water on four more pages** (owner picked from drawings: Expenses "seven glasses", Budget "tanks", More "two tanks and a grid", sign in "water at the bottom").
  - Glasses: the biggest of the seven days is full, the others are measured against it. They follow the search, category and tag, but not a scope of all time or a date range (no glasses there). An earlier month shows its last seven days; a month to come has none. A tapped day isn't remembered.
  - Budget lost the alert banner, the "where your income goes" bar and the bin on each row: the tanks say the same, and Remove category and "See its expenses" are in the category's sheet. Opening Budget still marks the alerts read. Savings and loan plans only get a tank once there is a plan; they fill up, categories drain.
  - The words stand above the water, never in it, so one text colour works at every level in every theme.
  - Sign in: one way to switch to Create account (the link in the water; the two tabs are gone). The water has its own place under the form, so it can't cover a field when the keyboard opens.
  - Motion: things arrive in order (`--i`, set by `:nth-child`, 40 ms apart), all done in about 1.3 s. A category's tank starts full and drains to its level; goals, glasses and More's tanks fill. `BudgetTank` holds its words and water until the sheet over it has closed. Reduced motion turns all of it off (block at the end of `styles.css`): add new ones there.
  - The sign-in shore moves by its margin, not a transform, so the water always reaches the bottom of the screen. For half a second it lies over the form's end, on purpose.
  - A sheet that opens from a row fades only its dim; fading the whole layer let the page show through it.
- **6.1.0, the pages under More** (owner picked each from drawings: Accounts "tanks", Savings "tall jars", Loans "two tanks", Planned "what will be left", Friends "faces", Groups "balance bars", Reports "the river"). Settings, What's new and the detail pages (a goal, an account, a group) stay plain on purpose.
  - **"Can I afford it?" replaced the Wishlist** (owner: "where i set a number and it tells me if i can afford it RN or not"; keep what people had saved: owner's pick, "Keep them underneath"). The look, one big tank that drops as you type, was my choice: the owner skipped that question. Three answers (`judge` in `domain/wishes.ts`): yes; only if you skip a plan (fits the month, but not with this month's upcoming plans); not right now. It judges by **this month's budget**, not by the accounts: when the accounts could pay, it says so and that it would go over the budget. The address stays `/wishlist` and the table `wishes` (backups, old links).
  - What the water means: Accounts = the account's share of all the money; Savings = saved of the target; Loans = what is still owed; Planned = what is left against today's.
  - Planned and "Can I afford it?" are about today, so with another month picked on Home they show no "left" and offer "Show this month". Overspent: Planned says it in words and shows no glasses. Plans that are due stay out of the sum (they wait for an answer on top).
  - Friends: "what is between you" counts only the loans both see (`linked`), matched by username; a loan written by hand under the same name isn't counted.
  - Groups: `GET /groups` sends up to 4 active members with an account (`people`), never for an invitation. Totals and bar lengths are per currency.
  - Reports: the ring is gone. The river and "Compared with" follow the app's month (the same as Home and Budget; the comparison lost its own month arrows). A stream is at least 1.5 px and every label gets 42 px, so small amounts stay readable. Money taken out of savings can't be a stream: the line under the number says it.
  - Deleting a goal and removing a person moved into their page or sheet; rows no longer carry a bin (settled people still do).
  - Initials on the pastel circles use `--on-pastel` everywhere: they were almost white on pastel in dark mode.
- **6.0.0, four themes** (owner: "rethink all five", then only four, "for every theme a primary and a secondary colour"; the owner chose each pair). Saffron and Denim are gone: Denim's accounts move to Silver, Saffron's to Racing Green (migration 038). Not picked: Amber, Amethyst and Terracotta themes, and Silver with a brushed texture (owner: without the texture).
  - Racing Green #0a4a2a + tan #dc9a62 · Crimson #7f0f2b + gold #e6b85c · Cobalt #134bc4 + flame #ff9f4a (id still `sea-glass`) · Silver #c3c9ce + amber #eba13a (id `silver`).
  - No texture in any water (owner: "remove the texture in crimson, and give them all a gradient like racing green"): all four share one recipe in `--water`, a soft light at the top corner over a light-to-deep fade.
  - Primary = the water, and the main button and links in light mode. Secondary = the wave (`--sec-band`) and the + (`--add`) in both modes, and the main button, links and active tab in dark mode.
  - Silver's water is the only light one: dark writing on it, and a deeper silver in light mode (`[data-look='silver'][data-theme='light']` has its own `--water`), or a full tank can't be told from an empty one. Its wave and icon use a deep amber (#8f4d04) for the same reason.
  - Contrast measured from pixels, every theme, dark and light, English and Arabic, on nine screens: all text at least 4.5:1 (large text 3:1).
  - Aliases `.IconSaffron` and `.IconDenim` are retired (Racing Green icon, `AppIcon.RETIRED`), `.IconSilver` is new. An app without them ignores the request for Silver's icon and keeps the icon it has. 6.1.0 (owner: "match the new colours"): the website's icon, the installed web app's icons, the store picture and the Android splash tile are tan on racing green too (`scripts/make-icons.mjs`; the launcher icons only come from `mobile/scripts/theme-icons.mjs`).
- **6.1.8, one look** (owner: "/unslop look at the whole app", then "Yes, all three").
  - Sizes come from one set: text 12 13 14 16 18 22 28 34 46 (88 only for the year in review), corners 8 12 16 20 or round, icons 16 18 22 26 at the default stroke. `sizes.test.ts` fails on any other.
  - A section of a page is `.part` (no box); a list without a box is `.list.is-open`; dated rows use `.ledger` + `DayMark`. `Card` is left for tanks, requests and things to answer, and Reports' lower half (not in that plan).
  - In Arabic a signed amount keeps its sign and digits in an inner left-to-right isolate (`fmtMoney`); signed text outside it goes through `ltr()`. Tags are `<bdi>`.
  - Savings words are "Put money in" / "Take out" (rows: "Money put in" / "Money taken out"), never Deposit / Withdraw.
  - Left as they were, the owner's call: a bin on every expense row, and the empty space at the top of Add expense.
- **6.1.9** (owner: "Yes, open it up"): the lower half of Reports is `.part` sections too (`.reports-page`). Its charts take the full width, and the year table fits all six columns at 320px.
- **6.1.9, second unslop pass** (owner: "Yes, all eight"): page content starts at the page edge, no 2px insets. Small buttons have 12px corners, only chips are pills. A person's colour is `user_id % 6`, sent by the server as `tone` (never the id), so two people in one group can share a colour. "Ask" cards use `.pill.is-quiet` and `--sec`, not the blue `--highlight`. 6.1.9 needs the API deployed too, not only the web files.
- **6.1.9, the waves** (owner's pick "deep water but every line moves on its own"): `TIDE_LINES` / `SMALL_LINES` in `domain/tide.ts`, drawn by `components/Waves.tsx` for Home, tanks and sign-in. A deeper line lightens the water above it, so the theme gradient stays and there are no seams. Lines never cross (unit test) and the words stay under `waveDepth`. Tanks don't rise and fall: there can be many on one page. The rise uses CSS `translate` so it shares the drift's layer.
- **6.1.10, the critique's six** (owner: "All six"):
  - `Sheet askFirst` (every expense form) compares the typed text with what was there when it opened and asks before closing. Only text counts: a changed category or day closes without asking. A confirm with a `cancel` label puts the focus on that safe button.
  - `useLayer` reads the opener while rendering, because React's autoFocus moves the focus before effects run. On touch phones focus goes back without a ring.
  - Pad and maths keys are `tabIndex={-1}`: they vanish when the field is left and took the focus with them.
  - A share of a goal is always written with `goalPct` (rounded down). Don't use `Math.round` for it.
  - "Everyday" spending (`everyday()` in `server/src/forecast.ts`) leaves out recurring bills and payments that repeat once a month in 3+ months within 10%. Weekday averages, the year review's busiest weekday and Patterns' weekend comparison use it. "You spend the most on …" needs at least 2 dates with spending on that weekday.
  - More's Accounts tank is full while there is money, as on Accounts; the budget level belongs to Home only.
  - `Tide` has no small version any more: words can't clear the wave in a thin strip, so Add expense uses `LeftStrip`. 6.1.11: that strip is a 3px line, not water (owner: the strip "looks shit"; picked the fine line over full-width water and no picture). Don't put water back there.
  - (6.1.10 found that an account opened on the first day of the budget month also got that month's income. Fixed in 6.2.0.)
- **6.2.0, offline and the first day** (owner: "fix the double income on first day signup, and also make it available when one's offline"):
  - Monthly income never counts on an account's own start day (`countsSql` in `accounts.ts`, balance and history alike). No live account was affected (checked 2027-01-02), so no migration.
  - The saved copy keeps every answer that has data, whatever its last check said, and stores it as a success. Before, `me` failed once offline, was left out of the next save, and the second offline start had nothing.
  - Restored answers are marked invalid, so opening the app always asks the server again. Without it the 30 s `staleTime` hid newer changes right after a reload (the forecast line, `v300.spec`).
  - Friends, groups, the inbox and loan requests are NOT in the saved copy: tried, and "Add shared expense" split a bill by the old member list (`v300-groups`). Shared money is online only.
  - `sw.js`: a page that fails, answers 5xx or takes over 4 s gets the shell stored at install. Navigations are NOT written to the cache any more: a newer index.html in an older cache names files the phone may not have.
  - The cache name also covers index.html, theme-init.js, the icon and the manifest, which are served from the cache.
  - 502/503 without JSON (nginx while the app restarts) count as "no connection", so an expense is queued. Not 504: the server may have saved it.
  - Capacitor serves only `errorPath` itself from the APK; `ShellClient.java` adds its css/js and `/retry`. The web app is not bundled in the APK on purpose: a phone without the service worker's copy has no sign-in or data either, and a bundled copy would grow stale.
