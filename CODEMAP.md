# CODEMAP.md: where things live

Snapshot of alpha 0.6.6 (2026-11-22). Update when files are added, moved or change purpose.
Items marked **(planned)** don't exist yet; they come from `HANDOFF.md`.

## Top level
| Path | Purpose |
|---|---|
| `web/` | React PWA (mobile-first UI) |
| `server/` | Express API, SQL migrations, API tests |
| `e2e/` | Playwright tests in a phone-sized browser against the real app |
| `mobile/` | Capacitor 8 Android shell (remote URL mode), `BudgetNativePlugin.java`, release script |
| `deploy/` | VPS ops: `Caddyfile`, `nginx-budget-me.conf`, `update.sh`, `backup-now.sh`, `restore.sh`, `backup-offsite.sh` (age + rclone), `restore-test.sh`, `check-health.sh` (alerts), `rollback.sh`, `lib.sh` (`load_env`, `alert`) |
| `design/` | Design notes, reference images, `screenshots/` (presentation pictures + `overview.png`), `critique/` (Impeccable design reviews: Home, whole app), `redesign-2026/` (before/after screenshots of the 2026 redesign, Option E look; Figma file and branding canvas links in MEMORY.md) |
| `scripts/` | `screenshots.mjs` (demo data + presentation screenshots), Windows dev helpers (`dev-server.cmd`, `n.cmd`, `setup-node.cmd`) using portable Node in `D:\devtools` |
| `Dockerfile` | Multi-stage: build web → build server → slim runtime (non-root, health check) |
| `docker-compose.yml` | Project `budget-me`: `db` (Postgres 16), `app`, `backup` (daily `pg_dump`) on an internal network |
| `.env.example` | All production settings (DB password, sign-up, admin, cookies, proxy, quotas, backups) |
| `DEPLOY.md` | Step-by-step VPS guide (firewall, secrets, HTTPS, backups, updates, admin page) |
| `.github/workflows/ci.yml` | CI: server typecheck+tests, web tests+build, npm audit, E2E, Docker build |
| `.github/workflows/deploy.yml` | Manual one-click deploy: tests (reuses `ci.yml`), then SSH `deploy/update.sh` |
| `.github/workflows/android.yml` | Android: debug APK on push, signed release + publish on tag `android-v*` |
| `.github/dependabot.yml` | Weekly dependency PRs |
| `docs/ANDROID_SELF_UPDATE.md` | Spec: APK hosting, download link, self-update (Phase 3) |
| `docs/PLAN-3.0.md` | Plan for 3.0.0: Smart forecast + Shared budgets (groups), with the owner's decisions; Phases A–D built (not released) |
| `docs/store/` | App-store images (Orion Store): `icon-512.png` + 4 phone screenshots from the demo account |
| `LICENSE` | GPL-3.0 |
| `docs/REVIEW-2026-11-21.md` | Whole-repo review: open gaps by priority (section A fixed in 0.6.1) |
| `CLAUDE.md` / `PROGRESS.md` / `MEMORY.md` / `HANDOFF.md` / `CODEMAP.md` | Working notes: rules, status, decisions, phase plan, this map |

## Server (`server/src/`)
| File | Purpose |
|---|---|
| `index.ts` | Entry: reads env, checks secrets, picks DB driver, runs migrations, creates owner, starts HTTP, trash purge timer, graceful shutdown |
| `app.ts` | `createApp()`: request logger, Helmet/CSP, `no-store` on `/api`, rate limiters (`ipKey`), Origin + CSRF header check, JSON limits, public routes (`/health`, `/version`, `/client-errors`, `/auth/*`), then `requireAuth`, then all routers; serves the SPA with cache headers |
| `totp.ts` | TOTP (RFC 6238) + base32 + backup codes, node:crypto only |
| `twoFactor.ts` | Two-step sign-in: login ticket → `/auth/login/2fa`, `/auth/2fa/setup` / `enable` / `disable` |
| `mail.ts` | `mailerFromEnv` (SMTP via nodemailer: the local `mail` Postfix service by default, plain only to local hosts via `isLocalMailHost`; or `MAIL_OUTBOX_DIR` files for dev/tests), sender `DEFAULT_FROM` (Masrofy <no-reply@masrofy.online>), reset-code email text (EN + AR), `sendInBackground` |
| `log.ts` | pino logger (`log`), `APP_VERSION` (from package.json), `requestLogger` (request id + access line), `requestId(res)` |
| `auth.ts` | Login, signup, logout, logout-all, change password, delete account, `requireAuth`, sessions, owner account, admin usernames |
| `admin.ts` | Admin page API: users, sign-up settings, delete user, one-time reset codes, audit log; `/auth/reset` handler |
| `routes.ts` | Main data API: `/state`, `/settings`, `/categories`, `/budget/:month` (+ copy-previous, clear-plans), `/expenses` (+ suggestions), `/incomes` (2.2.0 extra income), `/tags`, `/goals`, `/goal-entries`, `/loans`, `/loan-people`, `/reports/*` (year, compare, weekdays), `/backup` + `/backup/restore`, `/reset` |
| `recurring.ts` | Monthly recurring rules, due occurrences, add/skip, auto-add |
| `accounts.ts` | 4.0.0: accounts (`/accounts` list/create/rename/archive/delete-if-unused, `/accounts/:id/moves`, `/accounts/:id/fix`, `/account-transfers`, `/account-adjustments/:id`); `accountBalances` (start balance + signed movements from the start date to today, also in `/state` as `accounts`), `ownAccount` (400 for someone else's), `entryAccount` (5.7.1: a new entry's account, else the first), `POST /accounts/setup` (5.7.1: the required first step), `budgetMonthOf`; tables `accounts`, `account_transfers`, `account_adjustments` + `account_id` columns (migration 030) |
| `yearReview.ts` | 4.0.0: `yearMonths` (shared with `/reports/year`), `yearRange`, `yearReview` for `GET /reports/year-review?y=` (totals, top categories, biggest expense, busiest weekday, goals reached that year) |
| `repeats.ts` | 4.1.5: "Looks like it repeats" (`GET /recurring/suggestions`, `POST /recurring/suggestions/dismiss`); table `recurring_dismissals` (migration 031) |
| `wishes.ts` | 4.1.5: wishlist CRUD (`/wishes`, `/wishes/:id`); table `wishes` (migration 031) |
| `planned.ts` | 3.11.0: planned expenses (`/planned` list/create/edit/cancel, `/planned/:id/add` with the real amount, `/planned/:id/skip`), `plannedDue` for `/state`; table `planned_expenses` (migration 029) |
| `payday.ts` | 6.1.2: "Save on payday": `paydayDue` for `/state`, `/goals/:id/payday/save` and `/skip`; columns `goals.ask_payday`, `payday_done` (migration 039); web `components/Payday.tsx`; test `server/test/payday.test.ts`, E2E `payday.spec.ts` |
| `forecast.ts` | 3.0.0: `GET /forecast` (this month + history + bills) and `GET /patterns` (Reports → Patterns) |
| `groups.ts` | 3.0.0: shared budgets: `member()` check on every route, groups, invites (code + username), shared expenses, balances, activity |
| `groupBills.ts` | 3.2.0: repeating shared bills (monthly/weekly, ask first: due dates with Add/Skip, `claimBillDate` used by adding a shared expense, `billsDueFor` for the inbox) |
| `imports.ts` | 5.0.0: statement import (`/imports/preview`, `/imports`, `GET`/`DELETE /imports`), `POST /categorize`, `merchantPattern`, `learnRule` (merchant_rules); migration `032_imports_and_rules.sql`; test `server/test/imports.test.ts` |
| `split.ts` | 3.0.0: how a shared expense is divided (equal / shares / exact), same rules as `web/src/domain/groups.ts` |
| `friends.ts` | 3.0.0: friends (request + accept), linked loans (`loansFor`, `linkFor`, `friendName`), loan requests + proof screenshots, `/inbox`, `beforeAccountDelete` |
| `receipts.ts` | `/expenses/:id/receipt` upload/view/delete; file-type sniffing (JPEG/PNG/WebP/PDF); per-account quota |
| `avatars.ts` | 3.11 profile pictures: `PUT/DELETE /me/avatar`, `GET /users/:id/avatar` (self, accepted friends, shared groups only: `canSeeAvatar`), `avatarUrlSql` (the `?v=` address put on the user, friends and group members); table `user_avatars` (migration 028) |
| `undo.ts` | Deletes move rows to `trash` (also a whole goal or loan person); `/undo/:id`; `purgeTrash()` |
| `rollover.ts` | Budget rollover: unspent budget carried in per category (`carryChain` is unit-tested) |
| `backup.ts` | `exportBackup` (one snapshot, JSON v2) and `restoreBackup` (id remapping); the routes are in `routes.ts` |
| `export.ts` | `/export` CSV/XLSX for expenses, loans, savings by date range (Arabic headers); `/reports/tags` |
| `xlsx.ts` | Tiny dependency-free .xlsx writer |
| `validation.ts` | Zod schemas (money, names, passwords ≥10, signup, etc.) |
| `http.ts` | `HttpError`, `ah()` async wrapper, `errorHandler` (Zod/HttpError/PG codes → JSON; logs unexpected errors, 500 body has `requestId`) |
| `db.ts` | `Db` interface; `createPgDb()` (pg pool) and `createPgliteDb()`; transactions; type parsing |
| `migrate.ts` | Runs `server/migrations/*.sql` in order under a database lock (safe with several app containers) |
| `repo.ts` | Row → API shape mappers (camelCase) plus shared queries: `ensureMonth`, `loadBudget`, `expenseWhere`, `goalsWithBalance`, `recentActivity` |
| `dates.ts` | UTC calendar-date helpers |
| `limits.ts` | Per-account caps |
| `activity.ts` | 2.3.0: `noteActivity` (one row per account per day, app/browser) and `usageStats` for the admin area |
| `seed.ts` | Example data from `Student_Budget.xlsx` (`SEED_EXAMPLE_DATA=true`); 2.1.0 starter categories for new accounts (`insertStarterCategories`, `STARTER_CATEGORIES`) |
| `appRelease.ts` | `/api/app/android/latest` + `/api/app/android/apk/:file` (public, name-checked) from `DOWNLOADS_DIR/android` |

### Migrations (`server/migrations/`)
`001_init` users, sessions, categories, month_budgets, category_plans, expenses, goals, goal_entries, loan_entries ·
`002_month_start_day` · `003_receipts` · `004_recurring_and_undo` (recurring_rules, recurring_occurrences, trash) ·
`005_tags_split_currency` · `006_offline_client_id` · `007_admin_audit_resets` (app_settings, audit_log, password_resets) · `008_email` (users.email, reset `via`/`attempts`) · `009_two_factor` (totp columns, backup codes, login challenges) · `010_qol_icons_rollover_undo` · `011_remove_invite_code` (drops the saved invite code) · `012_expense_time_extra_income` (2.2.0: `expenses.time_of_day`, `incomes`, trash kind `income`) · `013_admin_gate_activity` (2.3.0: `sessions.admin_until`, `activity_days`) · `014_accent` (2.6.0: `users.accent`) · `015_accent_pairs` (Racing Green: accents become green/blue/mauve/slate/coffee) · `016_groups` (3.0.0: groups, members, invites, shared expenses + shares, settlements, activity, `expenses.group_expense_id`) · `017_friends_loans` (3.0.0: friendships, loan links + `loan_entries.link_id`, loan requests, proof screenshots) · `018_settlement_confirm` (3.0.0: two-step group payments, `group_settlements.confirmed_at`) · `019_group_bills` (3.2.0: repeating shared bills + handled dates) · `020_theme` (3.3.0: `users.theme`, Racing Green / Dark Aero) · `021_accent_themes` (3.4.0: accents became themes Midnight Ink / Velvet / a stone theme / Espresso) · `022_frutiger_aero` (3.5.0: Frutiger Aero becomes its own theme) · `023_remove_aero` (3.6.9: Aero themes removed, their users back on Racing Green) · `024_denim` (Denim theme added) · `025_remove_midnight` (3.9.10: Midnight Ink removed, its accounts on Denim) · `026_sea_glass` (3.9.10: Sea Glass theme) · `027_velvet_to_aubergine` (3.9.11: Velvet removed, its accounts on Aubergine Ink) · `028_avatars` (3.11: `user_avatars`, one profile picture per account) · `029_planned_expenses` (3.11.0: plans for a later day, status planned/added/skipped) · `030_accounts` (4.0.0: accounts, transfers, balance corrections, `account_id` on entries, `month_budgets.income_account_id`) · `034_remove_espresso` (5.0.7: Espresso accounts move to Denim) · `035_crimson` (5.2.2: the stone theme becomes Crimson, id `crimson`; accounts on any unlisted theme move to it) · `036_saffron` (5.4.0: Saffron replaces Aubergine Ink; accounts on any unlisted theme move to it) · `037_income_account` (5.7.1: income of months not started yet lands in an account) · `038_four_themes` (6.0.0: Denim's accounts move to Silver, Saffron's to Racing Green)

### Server tests (`server/test/`)
`api.test.ts` + `phase1..5.test.ts` + `reliability.test.ts` (0.6.0: version, request id, client errors, 500 shape) + `safety.test.ts` (0.6.1: admin limits, reset codes, split-locked loans) + `security.test.ts` (0.6.2) + `email.test.ts` (0.6.3) + `appRelease.test.ts` (0.6.5) + `twoFactor.test.ts` (0.6.6) + `spa.test.ts` (Express 5: static files, page fallback, no hidden-file leaks, APP_ONLY) + `ipKey.test.ts` (rate-limit key per IPv4 / IPv6 /56) + `qol.test.ts` (1.2.0: icons/colours, rollover, merge repeats, Undo for goals/people) + `starterCategories.test.ts` (2.1.0) + `v220.test.ts` (2.2.0: expense time, extra income) + `v230.test.ts` (2.3.0: one admin by email, admin gate, usage counts, audit fixes): vitest + supertest against PGlite.

## Web (`web/`)
| Path | Purpose |
|---|---|
| `index.html` | Shell; loads `theme-init.js` before paint (light/dark, language, and since 3.9.10 the theme, so the loading tile is in the theme's colours) |
| `public/manifest.webmanifest` | PWA manifest (standalone, portrait, "Add expense" shortcut) |
| `public/sw.js` | Service worker: shell cache `sb-shell-v4`, cache-first `/assets/`, network-first navigation, never caches `/api`; waits for `SKIP_WAITING` before taking over |
| `public/theme-init.js` | Applies saved theme/language before React loads |
| `public/icon-*.png`, `icon.svg` | App icons: mark 11 "Budget line M". All PNGs (web + Android launcher + splash) come from `scripts/make-icons.mjs` |
| `public/get-app.html`, `get-app.css` | "Get the Budget me app" page that browsers see when the server runs with `APP_ONLY=true` |
| `vite.config.ts` | Dev proxy `/api` → `:3000`, build to `dist/` |

### `web/src/`
| File | Purpose |
|---|---|
| `main.tsx` | React root: `ErrorBoundary` around QueryClient, Router, I18n, Overlay providers; global error hooks; registers `sw.js` in production |
| `swUpdate.ts` | Service worker registration, update detection (waiting worker or `/api/version` differs), `applyUpdate()`, `useUpdateReady()` |
| `errors.ts` | `reportClientError()` → `POST /api/client-errors`; `watchGlobalErrors()` |
| `App.tsx` | Auth gate, app lock, offline fallback, bottom tabs, routes (`/`, `/budget`, `/expenses`, `/loans`, `/savings`, `/savings/:id`, `/reports`, `/settings`, `/admin`) |
| `api.ts` | `fetch` wrapper: `/api` prefix, CSRF header, `X-Local-Date`, `ApiError` (adds "ref. xxxxxxxx" on server crashes); receipt upload |
| `state.tsx` | The month `/state` query, app context (`useApp`), month/date helpers |
| `offline.ts` | IndexedDB queue for offline expenses, `clientId`, sync, offline kit (`clearKit` also drops the offline copy) |
| `persist.ts` | Offline viewing: IndexedDB persister for the React Query cache (7 days, per version), `KEEP_OFFLINE` keys |
| `pin.ts` | App-lock PIN: PBKDF2 hash in localStorage, lockout backoff |
| `alertsSeen.ts` | 2.2.1: which budget alerts were read (per account, this device), `useSeenAlerts` |
| `receipt.ts` | Shrinks photos before upload |
| `i18n.tsx` / `i18n-ar.ts` | `t()` with English keys; Arabic dictionary; direction |
| `theme.ts` | Light/dark/system mode (per device) and the theme (saved on the account): `THEMES`, `THEME_INFO` (labels, swatches, status-bar colours), `THEME_TONES` (category/tile tones per theme), `applyLook`. CSS: the four Material themes and the theme icon tiles at the end of `styles.css` |
| `version.ts` | Version label text |
| `styles.css` | All styles, CSS variables for themes. The last blocks are the newest overrides (Aubergine Ink "Night reading", 4.2.1). Sea Glass's Cobalt tokens (5.0.6) sit in its main token block |
| `native.ts` | `isNative()`, `BudgetNative` + Capacitor plugins by name (camera, notifications, haptics, app, filesystem, share), `haptic`, `saveFile`, `nativeReceiptPhoto` |
| `motion.ts` | 3.12.0 motion helpers: `usePageEnter` (page fade/rise), `useLeaveLayer`/`leaveLayer` (sheets and dialogs slide/fade out), `useListMotion` (rows arrive/leave, FLIP), `reducedMotion`; 4.1.2: `crossfade` (theme/language view transition), `useSlideOnChange` (month slide). `ui.tsx` has `HeroMoney` (gliding hero number) and `MotionList` |
| `notify.ts` | Local notifications: budget 80/100%, recurring due, daily reminder, 2-weekly money check, month-end summary (pure parts unit-tested) |
| `widget.ts` | Android home-screen widget text for all four widgets (`widgetText`, no amounts while App lock is on or the Settings switch is off; `useWidgetAmounts`); 5.6.0 `widgetColors` sends the theme's light/dark palettes, repaint on `bm-theme` |
| `quickAdd.ts` | 5.6.0 the optional "Add expense" notification (`setQuickNote`, `useQuickNoteSync`) and the Quick Settings tile dialog (`addQuickTile`) |
| `update.ts` | Android update check (6 h), `updateNeed` (optional / required), download + install flow (unit-tested) |

`pages/`: `Dashboard`, `Budget`, `Expenses` (largest), `Loans`, `Savings` (+ GoalDetail), `Reports`, `Settings`, `Admin`, `Login`, `More` (2.0.0: the More tab, links to Savings, Loans, Reports, Settings). `Settings` (3.6.0) is a menu: identity card + six areas, each at `/settings/:section` (account, month, reminders, look, data, help). `Budget` (3.6.9) has `BudgetHelp`, the one-time "How this works" card (localStorage `bm-budget-help:<id>`). 4.2.0 rework: `Dashboard` (month bar header, pace bar `Bar2` with a today mark, `AccountsLine` card with account rows), `Expenses` (`.exp-sum` summary, `.nudge` repeat hint), `Budget` (`BudgetSplit`), `Savings` (`SavedByMonth`), `More` (profile row, `.more-tiles`). Styles: the "4.2.0 rework" block near the end of `styles.css` (Sea Glass's glass blocks were removed in 5.0.6). E2E: `e2e/tests/v420.spec.ts`.
`Permissions` (first-run permissions screen, Android app only).

`components/`: `ui` (cards, fields, money input, colours), `Overlays` (toasts, dialogs, undo toast), `Brand` (the "Masrofy"/"مصروفي" logo text + `BrandMark`), `Avatar` (3.11: a person's picture or initial: Settings, friends, group members), `ProfilePhoto` (3.11: the Settings sheet to choose, drag-and-zoom crop, save or remove your picture), `Illustration` (2.0.0 line drawings for empty states), `Splash` (loading screen + `SplashExit` fade into Home; same markup in `index.html`), `CategoryIcon` (category icon/colour badge + picker), `PullToRefresh`, `BudgetForms`, `IncomeSheet` (2.2.0: `IncomePanel` = monthly + extra income, `IncomeForm`), `AddExpense` (2.4.0: the one Add expense sheet, `useAddExpense`),
`charts`, `ReportCards`, `rows`, `SwipeRow` (4.1.4: `disabled` + `onLongPress` for select mode; the select bar, Move sheet and `useBulkActions` are in `pages/Expenses.tsx`, endpoints `/expenses/bulk-delete` + `/expenses/bulk-category` in `routes.ts`, test `server/test/bulk.test.ts`; `LeftoverToSavings` is in `Moments.tsx`; 4.1.4 look: `PairBars` + `compactMoney` in `charts.tsx`, the number pad inside `MoneyInput` in `ui.tsx` (`.numpad` CSS), `CategoryLookPicker` with theme tones in `CategoryIcon.tsx`, six themed empty scenes in `Illustration.tsx`), `useUndoDelete`, `Recurring`, `Tutorial` (first-run tour, 5 steps since 2.1.1; saves payday via `MonthStartPicker` and income via `saveBudget` from `BudgetForms`), `AppLock` +
`AppLockSettings`, `OfflineApp` + `OfflineQueue`, `ExportLinks`, `MonthStartPicker`, `SpendDaysPicker` (going-out days, `users.spend_days`, migration `033_spend_days.sql`; used by `dailyAllowance` in `domain/calc.ts`), `ContactCard` (contact email constant),
`PasswordRules` (live new-password checklist, `newPasswordError`), `ErrorBoundary` (crash screen with Reload + version). (`UpdateBar` was removed in 5.5.4: `swUpdate.ts` applies updates by itself at a quiet moment.)
`AndroidApp` (`NativeLayer`: back button / shortcut / resume; `UpdateGate`, `UpdateOffer`, `UpdateCard`, `GetAndroidAppCard`/`Link`), `RemindersCard`, `TwoFactorCard`; `SettingRows` (6.1.3: `SetRow`, `SetSwitch`, `SetField`, `SetGroup`, the rows every Settings page is made of). Pop-up forms (6.1.4): `Field` with `big`/`icon` + `FieldIcon` in `ui.tsx`, styles in the "6.1.4" block at the end of `styles.css` (they also cover `.offline-page`); sign-in has its own rows in the "6.1.5" block.
`Forecast` (3.0.0: `ForecastLine` in Home's band + the breakdown sheet, and `useForecast` shared with Budget's pace notes and the App shell's weekly note; maths in `domain/forecast.ts` incl. `categoryPace`, data from `GET /api/forecast` in `server/src/forecast.ts`),
`GroupExtras` (3.0.0: `SettleUp`, `AddShareToBudget`, `GroupActivity`), `WhatsNew` (sheet once after an update + `/whats-new` page; data in `whatsNew.ts`), page `Friends.tsx` (`/friends`: friends, loan requests, proof screenshots); `social.ts` (friends / loan requests / inbox queries), `inboxNotify.ts` (local notifications + More badge), `shareTarget.ts` (an image shared into the Android app, waiting to be attached);
`SharedExpenseForm` + `GroupInvite` (3.0.0 groups: add/edit a shared expense with equal / shares / exact split; 3.2.0: also sets up / edits a repeating bill and adds a due one filled in; owner's invite link + username invites), pages `Groups.tsx` (More → Groups, `JoinGroup` for `/join/:code`) and `GroupDetail.tsx` (`/groups/:id`); maths in `domain/groups.ts`; API in `server/src/groups.ts` (`member()` membership check, balances) + `server/src/split.ts`, tables in migration `016_groups.sql`,
`AccountPicker` (4.0.0: "Paid from" / "Goes into" chips on the entry forms; `AccountSetup` (5.7.1) is shown instead of the app until there is an account, E2E `v571.spec.ts`; `useAccounts`, `defaultAccountId` (last used on this phone, `bm-last-account:<uid>`), `useAccountName`; page `pages/Accounts.tsx` at `/accounts` + `/accounts/:id` from More: list + total, add/edit sheet, history, Transfer, Fix balance, archive/delete; Home's list is `AccountsLine` in `Dashboard.tsx`, the total is `Tide`'s big number (5.7.1); E2E `v400.spec.ts`), `YearReview` (4.0.0: full-screen tap-through cards; logic in `domain/yearReview.ts` (+ test); opened from Reports or by `YearWrapUp` in `Moments.tsx` once in January, key `bm-year:<uid>:<year>`), `Wishes` (4.1.5: `useWishes` query; page `pages/Wishlist.tsx` at `/wishlist` from More, afford logic in `domain/wishes.ts` (+ `domain/v415.test.ts`); E2E `v415.spec.ts`), `Recurring` also has `RepeatSuggestions` (4.1.5), `Planned` (3.11.0: `PlannedDue` "how did it go?" card on Home/Expenses/Planned, `PlannedList` + edit sheet, `usePlannedNotes`, `planToCalendar`; page `pages/Planned.tsx` at `/planned` from More; the Spent | Plan tab is in `Expenses.tsx` `ExpenseForm`; phone calendar via `addToCalendar` in `native.ts`, notes via `syncPlannedNotes` in `notify.ts`; E2E `planned.spec.ts`),
`Patterns` (3.0.0: Reports → Patterns card with Make recurring; which facts to say in `domain/patterns.ts`, data from `GET /api/patterns` in `server/src/forecast.ts`),
`Moments` (2.7.0, mounted in `App` `Shell`: one-time "Goal reached" sheet, loan paid-back note, once-a-month "How {month} went" sheet; remembered per account on the device), `useCountTo` (2.7.0: a figure that counts to its new value; since 5.7.0 only in the tutorial). The splash mark is inline SVG with the arrow-drawing cover (`Splash` `BootMark`, same in `index.html`). Haptics: `haptic`/`hapticPattern`/`hapticsOn` in `native.ts`.

5.0.0: `pages/Import.tsx` (`/import`: statement import, readers `domain/statement.ts` + `domain/xlsxRead.ts`). (Payment alerts came with it and went in 6.1.0; what is left is `stopPaymentAlerts` in `native.ts`, called by `NativeLayer`, and `forgetPaymentAlerts` in `BudgetNativePlugin.java`.) E2E `e2e/tests/v500.spec.ts`.
6.1.8: `sizes.test.ts` (text, corner and icon sizes keep to one set), `ltr()` in `domain/money.ts`; `.part` and `.list.is-open` at the end of `styles.css`.
5.6.2 (the tide): `domain/tide.ts` (where the water, words and pace mark sit), `components/Tide.tsx` (the picture on Home; Add expense has `components/LeftStrip.tsx` since 6.1.10), `components/Ledger.tsx` (`groupByDay`, `dayLabel`, `DayMark`; Home's recent list and Expenses). Home's top is `.tide` / `.tide-strip` / `.month-facts`; `Bar2`, `QuickAction` and `.home-band` are gone.
5.7.0 (animations): `components/covered.ts` (open sheets/dialogs store, `useCovered`, `useUncovered`), `components/RollingNumber.tsx` + `domain/roll.ts` (digits that roll; used by `HeroAmount roll`, `HeroMoney`, `Tide`), `components/GoalTank.tsx` (a goal as a tank of water), in `motion.ts`: `useAway`, `useOpenFromRow`. `useCountTo` is now only used by the tutorial. 6.1.9: `components/Waves.tsx` draws the moving lines for `Tide`, `GoalTank` and `LoginSea` (settings: `TIDE_LINES` / `SMALL_LINES` in `domain/tide.ts`).
6.0.0 (the water on other pages): `components/WeekGlasses.tsx` + `domain/week.ts` (seven glasses on Expenses; `useSevenDays` is shared with Home's chart), `components/BudgetTank.tsx` (Budget's tiles, `.tank` CSS shared with More), `components/LoginSea.tsx` (sign-in screens and the app offer), `components/Unfold.tsx` (folds a part of the page open and closed), `RollMoney` in `ui.tsx`, `useSettle` in `motion.ts`. E2E `v600.spec.ts`. 6.1.10: `SheetSide` and `askFirst` in `Overlays.tsx`, `Spendable` in `Dashboard.tsx`, `everyday()` in `server/src/forecast.ts`, E2E `v6110.spec.ts`.
6.1.0 (the pages under More): `components/Tank.tsx` (`TankFace`, `TankAdd`, `AddRow`: Accounts, Loans), `pages/Afford.tsx` ("Can I afford it?" at `/wishlist`, maths `judge` in `domain/wishes.ts`), `PageSum` + `OtherMonth` in `ui.tsx` (the big number of a page), `components/River.tsx` + `domain/river.ts` (Reports), `domain/plans.ts` (`planSteps`, Planned's glasses); jars, faces, group cards and bars, river: the "6.1.0" block in `styles.css`.
5.6.0: `domain/quickEntry.ts` (typed entry "250 coffee yesterday" → amount, what for, day, category; used by `ExpenseForm`), `components/QuickAddCard.tsx` (Settings → Reminders, Android app: the "Add expense" notification and the Quick Settings tile).
`domain/`: `calc.ts` (workbook formulas, pure) + `calc.test.ts`, `money.ts` (minor units, Arabic digits),
`gestures.ts` (swipe thresholds) + `phone.test.ts`.

## E2E (`e2e/`)
`playwright.config.ts`; `tests/`: `auth`, `contact`, `money`, `settings`, `phase1..5`, `reliability`, `safety`, `email`, `phase6`, `android`, `twofactor`, `onboarding`, `v220` (2.2.0), `v230` (2.3.0 thousands separators), `v240` (2.4.0 critique fixes) specs (emails read from `e2e/mail-outbox`), `helpers.ts`; `fixtures/` (receipt image, non-receipt file).

## Mobile (`mobile/`)
| Path | Purpose |
|---|---|
| `capacitor.config.ts` | `appId`, `server.url` from `BUDGET_ME_URL`, `allowNavigation`, fallback `www/` |
| `www/` | Offline/"can't reach server" fallback page (its css, js and `/retry` go through `ShellClient.java`, 6.2.0) |
| `android/` | Generated Android project; `AndroidManifest.xml` permissions, FileProvider, shortcut |
| `android/app/src/main/java/com/budgetme/app/BudgetNativePlugin.java` | Self-update, fingerprint unlock, open app settings, widget text, `setAppIcon` (3.5.0) |
| `android/app/src/main/java/com/budgetme/app/AppActivity.java`, `AppIcon.java` | 3.5.0: the real activity (extends MainActivity) and the per-theme launcher icon switch (activity-aliases in the manifest; Racing Green's is `.MainActivity`) |
| `scripts/theme-icons.mjs` | 3.5.0: renders the per-theme launcher icons into the mipmaps (`node mobile/scripts/theme-icons.mjs` from the repo root; `ONLY=<key>` renders one theme; 5.5.0: key `default` is Racing Green into the app's own `ic_launcher` files, and every icon has tide lines in its theme's second colour) |
| `android/app/src/main/java/com/budgetme/app/BudgetWidget.java` | Home-screen widget ("Left today" + Add expense, 3×1); also stores the widget text and redraws every widget; layout `res/layout/budget_widget.xml` |
| `android/app/src/main/java/com/budgetme/app/{QuickAddWidget,LeftTodayWidget,MonthWidget}.java` | 3.1.0 widgets: 1×1 Quick add, 1×1 Left today, 2×2 This month (ring); layouts `res/layout/widget_*.xml`, info `res/xml/widget_*_info.xml`, rings `res/drawable/widget_ring_*.xml` |
| `android/app/src/main/java/com/budgetme/app/WidgetPalette.java` | 5.6.0 the widgets' theme colours (from the web app; dark/light/system) |
| `android/app/src/main/java/com/budgetme/app/{QuickAddTile,QuickAddNotice}.java` | 5.6.0 Quick Settings tile "Add expense"; optional ongoing "Add expense" notification (+ boot/update receiver) |
| `android/app/src/main/res/xml/` | `shortcuts.xml` (Add expense), `file_paths.xml` (FileProvider), `data_extraction_rules.xml` (no backups) |
| `www/` | Fallback page when the server can't be reached (EN + AR) |
| `scripts/release.sh` | Build, sign, checksum, upload APK + `latest.json` |
| `version.json` | `versionCode` / `versionName` source of truth |

## On the VPS
`/opt/masrofy/` on the live server, `/opt/budget-me/` in the setup guide (repo checkout + `.env`), `backups/` (daily dumps), `downloads/android/`
(`latest.json` + last 3 APKs). Reverse proxy → `127.0.0.1:8090`.
