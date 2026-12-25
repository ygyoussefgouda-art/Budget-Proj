import { z } from 'zod';

const MAX = 1e13; // 100 billion in minor units; well inside JS safe integers

export const money = z.number().int().min(0).max(MAX);
export const positiveMoney = z.number().int().positive().max(MAX);

export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD')
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, 'is not a real date')
  .refine((s) => s >= '2000-01-01' && s <= '2100-12-31', 'must be between 2000 and 2100');

/** Budget month; limited to 2000–2100 so opening months cannot create unbounded rows. */
export const monthStr = z
  .string()
  .regex(/^(20\d\d|2100)-(0[1-9]|1[0-2])$/, 'must be YYYY-MM between 2000 and 2100');

export const id = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);

/** 4.0.0: a balance can be below zero (an overdrawn card); same bound as money. */
export const signedMoney = z.number().int().min(-MAX).max(MAX);
/** 4.0.0: what an account is (only picks its icon). Same list as the CHECK in migration 030. */
export const ACCOUNT_KINDS = ['cash', 'bank', 'wallet', 'other'] as const;
/** 4.0.0: which account a movement used; null = none (left out keeps "none" too). */
const accountRef = id.nullable().optional();

const text = (max: number) => z.string().trim().max(max);
/** 4.2.2: same shape as an offline clientId. */
const importKey = z.string().regex(/^[A-Za-z0-9-]{8,64}$/, 'is not a valid id');
const name = (max: number) => z.string().trim().min(1, 'is required').max(max);

export const CURRENCIES = ['EGP', 'USD', 'EUR', 'GBP', 'SAR', 'AED', 'KWD', 'QAR', 'JOD'] as const;
/** Accent colours (same list as the CHECK in migration 015 and `web/src/theme.ts`). 2.8.0: muted tonal pairs. */
export const ACCENTS = ['green', 'blue', 'mauve', 'slate', 'coffee'] as const;
/**
 * Themes (same list as the CHECK in migration 022 and `web/src/theme.ts`). Racing Green is the default. 3.4.0: the
 * accents became themes (blue -> Midnight Ink, mauve -> Velvet, slate -> Crimson, coffee -> Espresso); `accent` is
 * still accepted from older app versions but no longer changes anything.
 */
// 3.6.9 (owner): the Aero themes are removed (migration 023 moved their users to Racing Green)
// After 3.6.9 (owner): Denim added (migration 024), then Midnight Ink removed and replaced by Denim (migration 025)
// 3.9.10 (owner picked it): Sea Glass (migration 026)
// After 3.9.10 (owner: "remove velvet and make it a dark purple"): Velvet is replaced by Aubergine Ink (migration 027)
// 5.0.7 (owner: "remove espresso from everywhere"): Espresso is gone, its accounts moved to Denim (migration 034)
// 5.4.0 (owner picked it from ten ideas): Saffron replaces Aubergine Ink (migration 036)
// 6.0.0 (owner): four themes, each with a primary and a secondary colour. Denim's accounts moved to Silver and Saffron's to Racing Green (migration 038)
export const THEMES = ['racing-green', 'crimson', 'sea-glass', 'silver'] as const;
/** Removed themes and what replaced them, for old backups (the database was moved by migrations 023 and 025). */
export const RETIRED_THEMES: Record<string, (typeof THEMES)[number]> = { 'midnight-ink': 'silver', espresso: 'silver', denim: 'silver', velvet: 'racing-green', aubergine: 'racing-green', saffron: 'racing-green', 'dark-aero': 'racing-green', 'frutiger-aero': 'racing-green' };
/** An old accent's theme (3.4.0; blue went to Midnight Ink, then Denim, now Silver), for old backups. */
export const ACCENT_THEME: Record<string, (typeof THEMES)[number]> = { blue: 'silver', mauve: 'racing-green', slate: 'crimson', coffee: 'silver' };

/** Category icons and colours the app can draw (same lists as web/src/components/CategoryIcon.tsx). */
export const CATEGORY_ICONS = [
  'food', 'coffee', 'groceries', 'transport', 'car', 'fuel', 'home', 'bills', 'phone', 'internet', 'uni', 'books',
  'health', 'clothes', 'gifts', 'games', 'movies', 'travel', 'sport', 'kids', 'pets', 'beauty', 'repairs', 'other',
] as const;
export const CATEGORY_COLORS = ['green', 'gold', 'red', 'blue', 'purple', 'teal', 'pink', 'gray'] as const;
const categoryLook = {
  icon: z.enum(CATEGORY_ICONS).nullable().optional(),
  color: z.enum(CATEGORY_COLORS).nullable().optional(),
};

/** Names nobody can sign up with (the built-in account and look-alikes). */
export const RESERVED_USERNAMES = new Set(['owner', 'admin', 'administrator', 'root', 'system', 'support']);

// Shape only; the password rules (8+ characters with lower, upper, number, special) are checked by
// `checkNewPassword` in auth.ts, so the message can say exactly what is missing.
const newPassword = z.string().min(1, 'is required').max(200);

/** The rules a new password must meet (same list as the sign-up screen shows). Returns the ones missing. */
export function passwordProblems(pw: string): string[] {
  const missing: string[] = [];
  if (!/[a-z]/.test(pw)) missing.push('lowercase');
  if (!/[A-Z]/.test(pw)) missing.push('uppercase');
  if (!/[0-9]/.test(pw)) missing.push('number');
  if (!/[^A-Za-z0-9]/.test(pw)) missing.push('special');
  if (pw.length < 8) missing.push('length');
  return missing;
}

/** An email address (stored lower-case). Deliberately simple: the reset code proves it works. */
export const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'is too long')
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'is not a valid email address');

/** A tag: letters (any language, so Arabic works), numbers, - and _; stored lower-case without '#'. */
export const tag = z
  .string()
  .trim()
  .transform((s) => s.replace(/^#+/, '').toLowerCase())
  .pipe(z.string().regex(/^[\p{L}\p{N}_-]{1,30}$/u, 'Tags can use letters, numbers, - and _ (up to 30 characters).'));
const tagList = z
  .array(tag)
  .max(5, 'An expense can have at most 5 tags.')
  .transform((a) => [...new Set(a)]);

/** Paid in another currency: original amount (minor units), ISO code and the rate (account currency per 1 unit). */
const foreign = z.object({
  amount: z.number().int().positive().max(MAX),
  currency: z.string().regex(/^[A-Z]{3}$/, 'must be a 3-letter currency code'),
  rate: z
    .number()
    .positive()
    .max(1_000_000)
    .transform((r) => Math.round(r * 1e6) / 1e6),
});

/** Time of day, 24-hour "HH:MM". */
export const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'must be HH:MM');

/** Converted amount in the account currency (the app and the server compute it the same way). */
export const convert = (amount: number, rate: number) => Math.round(amount * rate);

export const schemas = {
  login: z.object({ username: z.string().trim().max(254).optional(), password: z.string().min(1).max(200) }),
  signup: z.object({
    username: z
      .string()
      .trim()
      .toLowerCase()
      .min(3, 'must be at least 3 characters')
      .max(30, 'must be at most 30 characters')
      .regex(/^[a-z0-9._-]+$/, 'can only use letters, numbers, dots, dashes and underscores')
      .refine((u) => !RESERVED_USERNAMES.has(u), 'is reserved, please choose another one'),
    email: email.optional(),
    password: newPassword,
    /** Language of the sign-up screen: names the starter categories. */
    lang: z.enum(['en', 'ar']).optional(),
  }),
  changePassword: z.object({ current: z.string().min(1).max(200), next: newPassword }),
  deleteAccount: z.object({ password: z.string().min(1).max(200) }),
  adminSettings: z.object({ allowSignup: z.boolean() }),
  adminDeleteUser: z.object({ confirmUsername: z.string().max(60), password: z.string().min(1).max(200) }),
  adminResetCode: z.object({ password: z.string().min(1).max(200) }),
  /** Big irreversible actions (erase all data, restore) confirm with the password. */
  withPassword: z.object({ password: z.string().min(1).max(200) }).passthrough(),
  /** A crash report from the web app (ErrorBoundary / window.onerror). Short, plain text only. */
  clientError: z.object({
    message: z.string().trim().min(1).max(500),
    stack: z.string().max(4000).optional(),
    componentStack: z.string().max(4000).optional(),
    page: z.string().max(300).optional(),
    version: z.string().max(30).optional(),
    kind: z.enum(['render', 'error', 'unhandledrejection']).optional(),
  }),
  resetPassword: z.object({
    /** The username or the account's email. */
    username: z.string().trim().toLowerCase().min(1).max(254),
    code: z.string().trim().min(6).max(40),
    password: newPassword,
  }),
  /** "Forgot password?": the username or the account's email; the code goes to the email on the account. */
  forgotPassword: z
    .object({
      login: z.string().trim().toLowerCase().min(1).max(254).optional(),
      email: z.string().trim().toLowerCase().max(254).optional(), // older app versions send { email }
    })
    .transform((b) => ({ login: b.login || b.email || '' }))
    .refine((b) => b.login.length > 0, 'Enter your username or email.'),
  setEmail: z.object({ email, password: z.string().min(1).max(200) }),
  settings: z
    .object({
      currency: z.enum(CURRENCIES).optional(),
      monthStartDay: z.number().int().min(1).max(28).optional(),
      spendDays: z.number().int().min(1, 'Pick at least one day.').max(127).optional(),
      rollover: z.boolean().optional(),
      mergeRepeats: z.boolean().optional(),
      accent: z.enum(ACCENTS).optional(),
      theme: z.enum(THEMES).optional(),
    })
    .refine((s) => Object.values(s).some((v) => v !== undefined), 'Nothing to change.'),
  budget: z.object({
    income: money,
    uniDays: z.number().min(0).max(7),
    uniWeeks: z.number().min(0).max(6),
    uniCost: money,
    savePlan: money,
    loanPlan: money,
    /** 4.0.0: the account the month's income lands in (first day of the month). */
    incomeAccountId: accountRef,
  }),
  plan: z.object({ planned: money }),
  categoryCreate: z.object({ name: name(60), planned: money.default(0), month: monthStr, perDay: z.boolean().default(false), ...categoryLook }),
  categoryUpdate: z.object({ name: name(60), planned: money.optional(), month: monthStr, perDay: z.boolean().optional(), ...categoryLook }),
  loanPersonRename: z.object({ borrowed: z.boolean(), from: name(60), to: name(60) }),
  loanPersonDelete: z.object({ borrowed: z.enum(['true', 'false']).transform((v) => v === 'true'), name: name(60) }),
  expense: z.object({
    date: isoDate,
    categoryId: id,
    description: text(200).default(''),
    /** My share, in the account currency (the whole bill when not split). */
    amount: positiveMoney,
    tags: tagList.default([]),
    /** Split with someone: their share becomes an "Owed to me" loan entry. */
    split: z.object({ person: name(60), share: positiveMoney, friendId: id.nullable().optional() }).nullable().optional(),
    foreign: foreign.nullable().optional(),
    /** Made on the phone for offline entries: sending it again never creates a second expense. */
    clientId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/, 'is not a valid id').optional(),
    /** Never merge this one into the last expense (e.g. a receipt is about to be attached to it). */
    noMerge: z.boolean().optional(),
    /** 2.2.0: time of day, "HH:MM" on the phone's clock (none on older expenses). */
    time: timeOfDay.nullable().optional(),
    accountId: accountRef,
    /** 4.2.2: saved from an import or a found payment: remember this description's category. */
    learn: z.boolean().optional(),
  }),
  /** 2.2.0: extra income on top of the month's fixed income. */
  income: z.object({ date: isoDate, amount: positiveMoney, description: text(200).default(''), accountId: accountRef }),
  goal: z.object({ name: name(60), target: positiveMoney, start: money.default(0), monthly: money.default(0), targetDate: isoDate.nullable().default(null), askPayday: z.boolean().optional() }),
  /** 6.1.2 "Save on payday": the amount shown on the button, and the account it comes from. */
  paydaySave: z.object({ amount: positiveMoney, accountId: accountRef }),
  /** 4.1.5 wishlist: something wanted, its price, and an optional think-it-over date. */
  wish: z.object({ name: name(60), price: positiveMoney, note: text(200).default(''), waitUntil: isoDate.nullable().default(null) }),
  /** 4.1.5: "Not recurring" on a suggested repeating payment. */
  repeatDismiss: z.object({ pattern: z.string().trim().min(1).max(200) }),
  /** 4.2.2: guess a category for each description (statement rows, found payments). */
  categorize: z.object({ items: z.array(text(200)).max(500) }),
  /** 4.2.2 statement import. importKey: the app's hash of the row, so the same file imported twice adds nothing. */
  importPreview: z.object({
    rows: z.array(z.object({ date: isoDate, amount: positiveMoney, kind: z.enum(['expense', 'income']), description: text(200).default(''), importKey: importKey })).min(1).max(500),
  }),
  importRows: z.object({
    accountId: accountRef,
    source: text(60).default(''),
    rows: z
      .array(
        z.object({
          date: isoDate,
          amount: positiveMoney,
          kind: z.enum(['expense', 'income']),
          description: text(200).default(''),
          importKey: importKey,
          categoryId: id.optional(),
        }),
      )
      .min(1)
      .max(500),
  }),
  goalEntry: z.object({ date: isoDate, deposit: z.boolean(), amount: positiveMoney, note: text(200).default(''), accountId: accountRef }),
  loan: z.object({
    date: isoDate,
    person: name(60),
    borrowed: z.boolean(),
    repayment: z.boolean(),
    amount: positiveMoney,
    note: text(200).default(''),
    /** 3.0.0: a friend on Masrofy. The entry becomes a linked loan they see too (`person` is then their username). */
    friendId: id.nullable().optional(),
    accountId: accountRef,
  }),
  recurringRule: z.object({
    categoryId: id,
    amount: positiveMoney,
    description: text(200).default(''),
    day: z.number().int().min(1).max(31),
    endDate: isoDate.nullable().optional(),
    autoAdd: z.boolean().default(false),
    paused: z.boolean().default(false),
    accountId: accountRef,
  }),
  recurringAction: z.object({ date: isoDate }),
  /** 3.11.0: an expense planned for a later day. */
  planned: z.object({ date: isoDate, categoryId: id, amount: positiveMoney, description: text(200).default(''), accountId: accountRef }),
  /** 3.11.0: answering a plan on its day; what's left out keeps the planned value. */
  plannedAdd: z.object({ amount: positiveMoney, categoryId: id.optional(), description: text(200).optional(), accountId: accountRef }),
  // 4.0.0 accounts
  account: z.object({
    name: name(40),
    kind: z.enum(ACCOUNT_KINDS).default('other'),
    /** What is in it today (may be negative, e.g. an overdrawn card). */
    balance: signedMoney.default(0),
  }),
  accountSetup: z.object({
    accounts: z.array(z.object({ name: name(40), kind: z.enum(ACCOUNT_KINDS), balance: signedMoney })).min(1).max(5),
  }),
  accountUpdate: z
    .object({ name: name(40).optional(), kind: z.enum(ACCOUNT_KINDS).optional(), archived: z.boolean().optional() })
    .refine((s) => Object.values(s).some((v) => v !== undefined), 'Nothing to change.'),
  accountFix: z.object({ actual: signedMoney, note: text(100).default('') }),
  transfer: z
    .object({ from: id, to: id, amount: positiveMoney, date: isoDate, note: text(100).default('') })
    .refine((t) => t.from !== t.to, { message: 'Pick two different accounts.', path: ['to'] }),
  accountMovesQuery: z.object({
    offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
    limit: z.coerce.number().int().min(1).max(200).default(50),
  }),
  // 3.0.0 groups
  groupName: z.object({ name: name(60) }),
  groupExpense: z.object({
    amount: positiveMoney,
    description: text(200).default(''),
    date: isoDate,
    paidBy: id,
    split: z.enum(['equal', 'shares', 'exact']).default('equal'),
    members: z
      .array(z.object({ memberId: id, weight: z.number().int().min(1).max(100).optional(), share: money.optional() }))
      .min(1, 'Pick at least one person to split with.')
      .max(20),
  }),
  // 3.2.0: a repeating shared bill (monthly on a day, or weekly on a weekday 0 = Sunday … 6 = Saturday)
  groupBill: z
    .object({
      amount: positiveMoney,
      description: name(200),
      paidBy: id,
      split: z.enum(['equal', 'shares', 'exact']).default('equal'),
      members: z
        .array(z.object({ memberId: id, weight: z.number().int().min(1).max(100).optional(), share: money.optional() }))
        .min(1, 'Pick at least one person to split with.')
        .max(20),
      every: z.enum(['month', 'week']),
      day: z.number().int().min(0).max(31),
      startDate: isoDate.optional(),
      paused: z.boolean().default(false),
    })
    .refine((b) => (b.every === 'month' ? b.day >= 1 : b.day <= 6), { message: 'Pick a valid day.', path: ['day'] }),
  groupBillSkip: z.object({ date: isoDate }),
  /** 3.2.0: adding a shared expense for a due repeating bill. */
  groupBillRef: z.object({ id, date: isoDate }).optional(),
  groupInviteUser: z.object({ username: z.string().trim().min(1, 'is required').max(60) }),
  groupBudgetShare: z.object({ categoryId: id }),
  groupSettlement: z.object({ from: id, to: id, amount: positiveMoney, date: isoDate, note: text(100).default('') }),
  // 3.0.0 Phase D: friends and loan requests
  friendRequest: z.object({ username: z.string().trim().min(1, 'is required').max(60) }),
  loanRequest: z.object({ friendId: id, amount: positiveMoney, note: text(200).default('') }),
  loanAnswer: z.object({ approve: z.boolean(), reason: text(200).default('') }),
  inviteCode: z.string().trim().min(10).max(20),
  /** Export: what, which dates (optional), file type, and header language. Expenses also take the list filters. */
  exportQuery: z.object({
    kind: z.enum(['expenses', 'loans', 'savings']),
    from: isoDate.optional(),
    to: isoDate.optional(),
    format: z.enum(['csv', 'xlsx']).default('csv'),
    lang: z.enum(['en', 'ar']).default('en'),
    q: z.string().trim().max(100).optional(),
    categoryId: id.optional(),
    tag: tag.optional(),
  }),
  /** Tag report range (same limits as the weekday one). */
  rangeQuery: z
    .object({ from: isoDate, to: isoDate })
    .refine((r) => r.to >= r.from, 'The end date is before the start date.')
    .refine((r) => Date.parse(r.to) - Date.parse(r.from) <= 400 * 86_400_000, 'Pick a range of at most 13 months.'),
  /** Weekday report range: at most ~13 months, so one request can't scan years of data. */
  weekdayQuery: z
    .object({ from: isoDate, to: isoDate })
    .refine((r) => r.to >= r.from, 'The end date is before the start date.')
    .refine((r) => Date.parse(r.to) - Date.parse(r.from) <= 400 * 86_400_000, 'Pick a range of at most 13 months.'),
  // 4.2.0: select several expenses in the list, then delete them or move them to one category
  expenseBulkDelete: z.object({ ids: z.array(id).min(1).max(300) }),
  expenseBulkMove: z.object({ ids: z.array(id).min(1).max(300), categoryId: id }),
  expenseQuery: z.object({
    from: isoDate.optional(),
    to: isoDate.optional(),
    q: z.string().trim().max(100).optional(),
    categoryId: id.optional(),
    tag: tag.optional(),
    limit: z.coerce.number().int().min(1).max(500).default(100),
    offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
  }),
};
