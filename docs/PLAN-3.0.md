# Masrofy 3.0.0 plan: Smart forecast + Shared budgets

Status: **plan, not started** (2026-11-29). Nothing here is built. The owner's four decisions are recorded at the end.

3.0.0 is a major version because Masrofy stops being "one person looking back at one month":
- **Smart forecast** looks forward: where the month is heading, while there is still time to act.
- **Shared budgets** let two or more accounts see the same money: the first data that isn't private to one `user_id`.

Order of building: forecast first (no data-model risk), then shared budgets (the big, careful part); both ship
together as one 3.0.0 (owner's decision).
Every phase keeps the project rules: money in minor units, Zod validation, CSRF header, per-account limits,
Egyptian Arabic for every string, the browser PWA working, nothing committed without the owner's go-ahead.

---

## Part 1: Smart forecast

### What the user sees

1. **Home, under the band: one forecast line** (replaces nothing; the band stays the hero).
   - On track: "At this pace you'll have about **1,250 EGP** left on 30 Nov."
   - Heading short: "At this pace the money runs out around **24 Nov**." + "What can I cut?" opens the breakdown.
   - Too early (fewer than 5 days of data this month and no history): the line is hidden, never a wild guess.
2. **Budget tab: pace on each category row.**
   - A thin marker on the bar shows where spending "should" be by today; rows on pace to go over say so
     quietly ("On pace to go over by ~200 EGP") before they turn amber.
3. **Forecast sheet** (tap the Home line): the month's projection broken down.
   - Spent so far · bills still due (recurring rules due before month end) · expected everyday spending
     (pace × days left) · = expected left.
   - The three categories that move the result most, each with "if you keep this to X/day you finish with Y".
4. **Reports: "Patterns" card**: facts from the account's own history, at most three at a time.
   - "Weekends cost you 40% more than weekdays."
   - "Your subscriptions add up to 320 EGP a month" (repeating same-amount expenses not yet set as recurring,
     with "Make recurring" on each).
   - "This month you're spending 18% less than your 3-month average."
5. **Weekly nudge (Android, local notification, on by default: owner's decision)**: once a week at the reminder
   time, only when the forecast changed side ("now heading short"); a Settings switch turns it off.

### How the numbers are made (no AI, nothing leaves the server)

- **Expected everyday spending per day** = a blend of this month's pace and the account's history:
  - this month: spending so far ÷ days so far (excluding big one-offs above 3× the median day);
  - history: the same weekday's average over the last 3 budget months (the weekday report already computes it);
  - weight shifts from history to this month as the month goes on (day 5: 30/70, day 20: 80/20).
- **Bills still due** = recurring rules due between tomorrow and the month's last day (already known exactly).
- **Projection** = money left now − bills still due − expected everyday spending × days left.
- **Run-out date** = the first day the running projection crosses zero.
- **Category pace** = the same per category (category's own history + this month), compared with its plan.
- **Subscriptions** = expenses with the same category and description (or same amount ± 5%) in at least
  3 of the last 4 months, not already a recurring rule.
- All of it respects the month start day and the phone's local date (`X-Local-Date`), like everything else.
- Wording always says "about" and "at this pace": it's a projection, not a promise.

### Build

| Piece | Where |
|---|---|
| Pure forecast maths (projection, run-out, pace, subscriptions) | `web/src/domain/forecast.ts` + unit tests (Vitest), mirrored server-side only if needed |
| History aggregates (daily totals for 3 months, repeating expenses) | `GET /api/forecast?month=` in `server/src/routes.ts`, one query set, `Cache-Control: no-store` |
| Home line + sheet | `web/src/components/Forecast.tsx`, mounted in `Dashboard.tsx` |
| Budget pace marker | `BudgetRowTile` in `rows.tsx` |
| Reports "Patterns" | `ReportCards.tsx` |
| Weekly nudge | `notify.ts` (existing local notifications), Settings switch |

No migration needed. Tests: domain unit tests for every rule (early month, no history, a one-off spike,
start day ≠ 1), an API test, E2E for the Home line, the sheet and "Make recurring".

---

## Part 2: Shared budgets with friends

### The idea in one line

A **group** ("Flat 4B", "Dahab trip", "Study group snacks") is a shared list of spending between Masrofy accounts.
Anyone in it adds what they paid; the app keeps who-owes-whom and the fewest payments to settle up.
**Your share is what counts in your own budget**, never the whole bill.

### What the user sees

1. **More → Groups** (new): your groups with your balance in each ("You're owed 340 EGP", "You owe 120 EGP").
2. **A group page**:
   - balance strip: each member's balance (green owed, ink owes), "Settle up" button;
   - shared expenses list (who paid, how it was split, your share);
   - "+ Add shared expense": amount, what for, who paid (default you), split equally / by shares / exact amounts,
     between which members (default all).
3. **Settle up**: shows the fewest payments that clear everything ("Omar pays you 220 EGP, Sara pays Omar 80 EGP"),
   and "Mark as paid" records it (with the wallet note "cash / Vodafone Cash / InstaPay" as free text).
4. **Your budget stays honest**: when a shared expense includes you, the app **asks** "Add your share to your
   budget?" (owner's decision) with a category (default "Shared"), so Home, Budget and reports count only your
   part, and only when you say so.
5. **Invites (owner: both)**: the group owner shares an **invite link/code** (expires in 7 days, single group, can be
   revoked), or invites by **exact username** (the other person must accept). No search, no browsing of other
   users, no emails shown to members.
6. **Moments** reuse 2.7.0: "All settled in Dahab trip" (success tap) when every balance reaches 0.
7. Arabic and RTL throughout; works in the browser and the APK (online only at first; see Offline below).

### Rules that keep it safe and fair

- **Who sees what**: only current members see a group; every query checks membership (a new helper
  `requireMember(groupId)` in front of every group route, the group equivalent of the `user_id` rule).
- **Who can change what**: the person who added an expense (or who paid it) can edit/delete it; others can't,
  but can comment "this is wrong" (a flag the adder sees). Deletes go through the existing trash + Undo.
- **History is kept**: editing an expense records who changed what (a small group activity log), so nobody can
  quietly change an amount.
- **Leaving**: you can leave only when your balance is 0 (or the group owner removes you after settling);
  your past expenses stay, shown as "former member".
- **Deleting your account**: your personal data is deleted as today; in groups you become "former member"
  with your amounts kept, so the others' balances don't break.
- **Currency**: a group has one currency label (the creator's); members see that label inside the group.
  Converting between currencies is out of scope for 3.0.
- **Limits** (`limits.ts`): groups per account 20, members per group 20, shared expenses per group 5,000,
  open invites per group 10. Rate limits on joining and inviting (codes can't be guessed: 10+ random characters,
  stored hashed, like reset codes).
- **Admin stats**: counts only (groups, active groups), never contents.
- **Backups**: your backup includes your groups' expenses as a read-only copy (restoring never changes a group).

### Data model (one migration, `016_groups.sql`)

```
groups(id, name, currency, created_by → users, created_at, archived_at)
group_members(group_id, user_id → users ON DELETE SET NULL, role 'owner'|'member', joined_at, left_at, former_name)
group_invites(id, group_id, code_hash, created_by, expires_at, used_by, used_at, revoked_at)
group_expenses(id, group_id, paid_by, amount, description, date, created_by, created_at, updated_at, deleted_at)
group_expense_shares(expense_id, user_id, share)            -- shares sum to the amount (checked server-side)
group_settlements(id, group_id, from_user, to_user, amount, date, note, created_by, created_at)
group_activity(id, group_id, user_id, kind, detail jsonb, created_at)
expenses.group_expense_id (nullable)                         -- links your personal share to the shared expense
```

Balances are computed, not stored: paid − own shares ± settlements. "Fewest payments" is the standard
greedy settle-up over the balances (largest creditor with largest debtor until all are 0).

### Build

| Piece | Where |
|---|---|
| Migration + membership helper + routes (`/groups`, `/groups/:id`, `/groups/:id/expenses`, `/invites/:code`, `/settle`) | `server/migrations/016_groups.sql`, `server/src/groups.ts`, mounted after `requireAuth` in `app.ts` |
| Validation | `server/src/validation.ts` (group, shared expense with split rules, settlement, invite) |
| Settle-up and split maths | `web/src/domain/groups.ts` (+ the same rules server-side) with unit tests |
| Screens | `web/src/pages/Groups.tsx`, `GroupDetail.tsx`, `components/SharedExpenseForm.tsx`, `SettleUp.tsx` |
| Personal share link | `saveExpense` gains `groupExpenseId`; editing the shared expense updates each member's share |
| Security tests | cross-account: non-members get 404 on every group route; former members read-only; invite reuse/expiry |

### Offline and updates

- 3.0 shared actions need a connection (clear message offline). Personal offline logging stays as it is.
- There is no push server, so others' changes appear when you open the group or pull to refresh.
  A small "updated just now / 5 min ago" line says how fresh it is. (Real-time sync could come later.)

---

## Part 3: Friends and linked loans (owner's request, 2026-11-29; built in Phase D)

- **Friends: request + accept.** Send a friend request by exact username; the other person accepts in the app.
  Nobody can be linked to a loan without having accepted. Unfriending stops new links; past linked loans stay.
- **Linked loans: both see it.** When you borrow from / lend to someone, you can pick a friend instead of typing a
  name. The loan then shows on both sides with the direction flipped ("I owe Omar 500" = Omar's "Owed to me 500");
  either side can log a repayment and both see the same balance. Plain-name loans (people not on the app) stay as
  they are, private to you.
- **Friends are used elsewhere too:** inviting a friend to a group by picking them (no typing), and splitting an
  expense with a friend makes their part a linked loan.
- Data (new migration in Phase D): `friendships(id, requester, addressee, status 'pending'|'accepted', created_at,
  accepted_at)` with one row per pair; a linked loan is one shared record both accounts read (scoped by being one
  of its two people), never a copy that can drift.

### Loan requests between friends (owner's request, 2026-11-29; Phase D)

1. **Ask**: from a friend's page (or Loans → "Ask a friend"), you ask for an amount with an optional note.
2. **They answer**: the friend gets a notification and an in-app card: **Approve** or **Decline** (with an
   optional reason). You're told either way.
3. **They send the money** (InstaPay, Vodafone Cash, cash; outside Masrofy) and tap **"I sent it"**, optionally
   attaching the transfer screenshot as proof.
4. **You're told it arrived**: a notification "Omar sent you 500 EGP", and the loan appears on both sides as a
   linked loan (yours "I owe Omar 500", theirs "Owed to me 500"). Repayments work like any linked loan.
   You can tap "Not received" if it didn't arrive (it goes back to "approved, not sent").
- States: requested → approved / declined / cancelled (by you, before they answer) → sent → (received). Only the
  two people involved can see a request. Rate-limited, and capped per account like other collections.
- **InstaPay screenshots from the share button**: Masrofy becomes an Android **share target** for images, so in
  InstaPay (or Gallery) Share → Masrofy opens "Attach to…" with the open loan requests/loans to pick from. The
  image is stored like receipts (same size/type checks and quota) and only the two people can open it. This needs
  a native change (intent filter + share plugin) and so **a new APK** (versionCode bump); the browser PWA gets a
  normal "Attach screenshot" picker instead.
- **Notifications, honestly**: Masrofy has no push server (no Firebase, by design), so a notification appears when
  the other person's app next opens or comes back to the foreground, and while it's open (a light check about
  once a minute). It is not instant when their app is fully closed. Real push (Firebase Cloud Messaging) would make
  it instant but sends data through Google; that is the owner's call, not part of this plan.

---

## After 3.0.0 (owner, 2026-11-29)

- **Repeating shared bills** in a group (monthly rent, internet), so a flat doesn't re-type them each month. **Built in 3.2.0** (ask first, monthly or weekly; see MEMORY.md).

---

## Phases and versions

| Phase | Scope | Ships as |
|---|---|---|
| A | Forecast maths + `/forecast` + Home line + sheet | held for 3.0.0 |
| B | Budget pace marker, Reports "Patterns", "Make recurring", weekly nudge (on by default, Android) | held for 3.0.0 |
| C | Groups: migration, membership, invites (link + username), shared expenses, balances | 3.0.0-beta, tested locally with two accounts |
| D | Settle up, "add your share?" prompt + personal-share link, activity log, leaving/deleting rules, moments; **friends (request + accept), linked loans and loan requests with InstaPay screenshot share target** (Part 3; needs a new APK) | 3.0.0 |
| E | Impeccable critique + polish of the new screens, full E2E, before/after page | 3.0.0 release (one version) |

Each phase: server typecheck + tests, web tests + build, full E2E, before/after Artifact for UI changes,
version bump only when the owner says, PROGRESS/MEMORY/CODEMAP updated.

## Owner's decisions (2026-11-29)

1. **Personal budget: ask each time.** When a shared expense includes you, the app asks
   "Add your 85 EGP share to your budget?" with a category picker (default "Shared"); "Not now" leaves it out,
   and the shared expense shows "not in your budget" with an "Add to my budget" button for later.
2. **Invites: both.** An expiring invite link/code to share (e.g. on WhatsApp), and invite by exact username
   (the other person accepts inside the app).
3. **Forecast nudge: on by default** for the Android app, with a switch under Settings → Vibration's card
   ("Weekly forecast note"). It fires at most once a week, only when the forecast changes side.
4. **Versions: one 3.0.0.** The forecast is held until groups are ready; phases A–E are built in order on one
   `phase-3-forecast-groups` branch and released together (no 2.9).
