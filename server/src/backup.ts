import { z } from 'zod';
import type { Db } from './db.js';
import { HttpError } from './http.js';
import { ACCENT_THEME, ACCENTS, RETIRED_THEMES, THEMES, CATEGORY_COLORS, CATEGORY_ICONS, CURRENCIES, isoDate, monthStr, tag, timeOfDay } from './validation.js';

/**
 * Backup format (version 2). Same table/column names as the original phone
 * app's export (version 1), so old phone backups can be restored here too.
 * Ids are only used to link rows inside the file; they are remapped on restore.
 */
export async function exportBackup(db: Db, userId: number) {
  // One snapshot: an edit made while the file is written can't leave an entry without its goal.
  return db.tx(async (t) => {
  await t.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const q = (sql: string) => t.query(sql, [userId]).then((r) => r.rows);
  return {
    app: 'student_budget',
    version: 2,
    exportedAt: new Date().toISOString(),
    settings: (
      await t.query('SELECT currency, month_start_day AS "monthStartDay", spend_days AS "spendDays", rollover, merge_repeats AS "mergeRepeats", accent, theme FROM users WHERE id = $1', [userId])
    ).rows[0],
    tables: {
      categories: await q('SELECT id, name, is_uni, sort, icon, color FROM categories WHERE user_id = $1 ORDER BY sort, id'),
      // 4.0.0 accounts
      accounts: await q('SELECT id, name, kind, start_balance, start_date, sort, archived FROM accounts WHERE user_id = $1 ORDER BY sort, id'),
      month_budgets: await q(
        `SELECT month, income, uni_days, uni_weeks, uni_cost, save_plan, loan_plan, income_account_id
         FROM month_budgets WHERE user_id = $1 ORDER BY month`,
      ),
      category_plans: await q('SELECT month, category_id, planned FROM category_plans WHERE user_id = $1 ORDER BY month'),
      goals: await q('SELECT id, name, target, start_balance, monthly, sort, target_date, ask_payday, payday_done FROM goals WHERE user_id = $1 ORDER BY sort, id'),
      goal_entries: await q(
        'SELECT id, goal_id, date, type, amount, note, account_id FROM goal_entries WHERE user_id = $1 ORDER BY date, id',
      ),
      expenses: await q(
        `SELECT id, date, category_id, description, amount, tags, orig_amount, orig_currency, fx_rate, time_of_day, account_id
         FROM expenses WHERE user_id = $1 ORDER BY date, id`,
      ),
      incomes: await q('SELECT date, amount, description, account_id FROM incomes WHERE user_id = $1 ORDER BY date, id'),
      loan_entries: await q(
        'SELECT id, date, person, direction, kind, amount, note, expense_id, account_id FROM loan_entries WHERE user_id = $1 ORDER BY date, id',
      ),
      recurring_rules: await q(
        `SELECT id, category_id, amount, description, day_of_month, start_date, end_date, auto_add, paused, account_id
         FROM recurring_rules WHERE user_id = $1 ORDER BY id`,
      ),
      // Which occurrences were already added or skipped, so a restore doesn't make them due again.
      recurring_done: await q('SELECT rule_id, due_date, status FROM recurring_occurrences WHERE user_id = $1 ORDER BY rule_id, due_date'),
      // 3.11.0: plans not answered yet (answered ones already live on as expenses).
      planned_expenses: await q(
        `SELECT category_id, due_date, amount, description, account_id FROM planned_expenses WHERE user_id = $1 AND status = 'planned' ORDER BY due_date, id`,
      ),
      account_transfers: await q('SELECT from_account_id, to_account_id, amount, date, note FROM account_transfers WHERE user_id = $1 ORDER BY date, id'),
      account_adjustments: await q('SELECT account_id, amount, date, note FROM account_adjustments WHERE user_id = $1 ORDER BY date, id'),
      // 4.1.5
      wishes: await q('SELECT name, price, note, wait_until FROM wishes WHERE user_id = $1 ORDER BY id'),
      recurring_dismissals: await q('SELECT pattern FROM recurring_dismissals WHERE user_id = $1 ORDER BY pattern'),
      // 4.2.2: which category a shop belongs to (learned from imports and found payments)
      merchant_rules: await q('SELECT pattern, category_id, hits FROM merchant_rules WHERE user_id = $1 ORDER BY id'),
    },
    // 3.0.0: a read-only copy of the groups you're in (restoring a backup never changes a group).
    shared: {
      groups: await q(
        `SELECT g.name, g.currency,
           (SELECT COALESCE(json_agg(json_build_object('date', e.date, 'description', e.description, 'amount', e.amount,
                     'paidBy', p.display_name, 'myShare', COALESCE(s.share, 0)) ORDER BY e.date, e.id), '[]'::json)
            FROM group_expenses e JOIN group_members p ON p.id = e.paid_by
            LEFT JOIN group_expense_shares s ON s.expense_id = e.id AND s.member_id = m.id
            WHERE e.group_id = g.id AND e.deleted_at IS NULL) AS expenses
         FROM group_members m JOIN groups g ON g.id = m.group_id
         WHERE m.user_id = $1 AND m.status IN ('active', 'left') ORDER BY g.id`,
      ),
    },
  };
  });
}

// Same limits as the normal API, so a backup can never hold values the app itself would refuse.
const int = z.coerce.number().int().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER);
const amount = z.coerce.number().int().min(0).max(1e13);
const bool = z.union([z.boolean(), z.literal(0), z.literal(1)]).transform((v) => v === true || v === 1);
const str = (max: number) => z.string().max(max).nullish().transform((v) => (v ?? '').trim());
const name = (max: number) => z.string().trim().min(1).max(max);
/** 4.0.0: which account (an id inside the file); older backups have none. */
const accRef = int.nullish();

const backupSchema = z.object({
  app: z.literal('student_budget', { error: 'This is not a Masrofy backup.' }),
  version: z.number().int().min(1).max(2).optional(),
  settings: z
    .object({ currency: z.enum(CURRENCIES).optional(), monthStartDay: z.number().int().min(1).max(28).optional(), spendDays: z.number().int().min(1).max(127).optional().catch(undefined), rollover: z.boolean().optional(), mergeRepeats: z.boolean().optional(), accent: z.enum(ACCENTS).optional().catch(undefined), theme: z.preprocess((v) => RETIRED_THEMES[v as string] ?? v, z.enum(THEMES).optional()).catch(undefined) })
    .optional(),
  tables: z.object({
    categories: z
      .array(
        z.object({
          id: int,
          name: name(60),
          is_uni: bool,
          sort: int.default(0),
          // Added in 1.2.0; older backups have none. An unknown value is dropped rather than failing the restore.
          icon: z.enum(CATEGORY_ICONS).nullish().catch(null),
          color: z.enum(CATEGORY_COLORS).nullish().catch(null),
        }),
      )
      .max(200),
    // 4.0.0+: accounts; older backups have none.
    accounts: z
      .array(
        z.object({
          id: int,
          name: name(40),
          kind: z.enum(['cash', 'bank', 'wallet', 'other']).catch('other'),
          start_balance: int,
          start_date: isoDate,
          sort: int.default(0),
          archived: bool.default(false),
        }),
      )
      .max(20)
      .default([]),
    month_budgets: z
      .array(
        z.object({
          month: monthStr,
          income: amount,
          uni_days: z.coerce.number().min(0).max(7),
          uni_weeks: z.coerce.number().min(0).max(6),
          uni_cost: amount,
          save_plan: amount,
          loan_plan: amount,
          income_account_id: accRef,
        }),
      )
      .max(1300),
    category_plans: z.array(z.object({ month: monthStr, category_id: int, planned: amount })).max(50_000),
    goals: z
      .array(z.object({ id: int, name: name(60), target: amount, start_balance: amount, monthly: amount, sort: int.default(0), target_date: isoDate.nullish().catch(null), ask_payday: z.boolean().default(false).catch(false), payday_done: isoDate.nullish().catch(null) }))
      .max(200),
    goal_entries: z
      .array(z.object({ id: int.optional(), goal_id: int, date: isoDate, type: z.enum(['deposit', 'withdrawal']), amount, note: str(200), account_id: accRef }))
      .max(50_000),
    expenses: z
      .array(
        z.object({
          id: int.optional(),
          date: isoDate,
          category_id: int,
          description: str(200),
          amount: amount.refine((v) => v > 0),
          // 0.5.4+: tags, foreign currency
          tags: z.array(tag).max(5).nullish().transform((v) => [...new Set(v ?? [])]),
          orig_amount: amount.refine((v) => v > 0).nullish(),
          orig_currency: z.string().regex(/^[A-Z]{3}$/).nullish(),
          fx_rate: z.coerce.number().positive().max(1_000_000).nullish(),
          // 2.2.0+: time of day; a bad value is dropped rather than failing the restore.
          time_of_day: timeOfDay.nullish().catch(null),
          account_id: accRef,
        }),
      )
      .max(50_000),
    // 2.2.0+: extra income; older backups have none.
    incomes: z
      .array(z.object({ date: isoDate, amount: amount.refine((v) => v > 0), description: str(200), account_id: accRef }))
      .max(20_000)
      .default([]),
    loan_entries: z
      .array(
        z.object({
          id: int.optional(),
          date: isoDate,
          person: name(60),
          direction: z.enum(['borrowed', 'lent']),
          kind: z.enum(['principal', 'repayment']),
          amount: amount.refine((v) => v > 0),
          note: str(200),
          expense_id: int.nullish(), // 0.5.4+: the split expense it belongs to
          account_id: accRef,
        }),
      )
      .max(20_000),
    // Added in 0.1.0 (recurring expenses); older backups don't have them.
    recurring_rules: z
      .array(
        z.object({
          id: int,
          category_id: int,
          amount: amount.refine((v) => v > 0),
          description: str(200),
          day_of_month: z.coerce.number().int().min(1).max(31),
          start_date: isoDate,
          end_date: isoDate.nullish(),
          auto_add: bool,
          paused: bool,
          account_id: accRef,
        }),
      )
      .max(100)
      .default([]),
    recurring_done: z
      .array(z.object({ rule_id: int, due_date: isoDate, status: z.enum(['added', 'skipped']) }))
      .max(50_000)
      .default([]),
    // Added in 3.11.0; older backups don't have them.
    planned_expenses: z
      .array(z.object({ category_id: int, due_date: isoDate, amount: amount.refine((v) => v > 0), description: str(200), account_id: accRef }))
      .max(200)
      .default([]),
    account_transfers: z
      .array(z.object({ from_account_id: int, to_account_id: int, amount: amount.refine((v) => v > 0), date: isoDate, note: str(100) }))
      .max(20_000)
      .default([]),
    account_adjustments: z
      .array(z.object({ account_id: int, amount: int.refine((v) => v !== 0), date: isoDate, note: str(100) }))
      .max(5_000)
      .default([]),
    // 4.1.5; older backups have none.
    wishes: z
      .array(z.object({ name: name(60), price: amount.refine((v) => v > 0), note: str(200), wait_until: isoDate.nullish().catch(null) }))
      .max(200)
      .default([]),
    recurring_dismissals: z.array(z.object({ pattern: z.string().trim().min(1).max(200) })).max(500).default([]),
    // 4.2.2; older backups have none.
    merchant_rules: z
      .array(z.object({ pattern: z.string().trim().min(1).max(120), category_id: int, hits: int.default(1) }))
      .max(2_000)
      .default([]),
  }),
});

/** Replaces ALL of the user's data with the backup, atomically. */
export async function restoreBackup(db: Db, userId: number, body: unknown) {
  const parsed = backupSchema.safeParse(body);
  if (!parsed.success) {
    const i = parsed.error.issues[0];
    const where = i.path.length ? ` (${i.path.join('.')})` : '';
    throw new HttpError(400, `Restore failed, nothing was changed: ${i.message}${where}`);
  }
  const t = parsed.data.tables;
  const settings = parsed.data.settings;
  await db.tx(async (q) => {
    if (settings?.currency) await q.query('UPDATE users SET currency = $1 WHERE id = $2', [settings.currency, userId]);
    if (settings?.monthStartDay) {
      await q.query('UPDATE users SET month_start_day = $1 WHERE id = $2', [settings.monthStartDay, userId]);
    }
    // 5.0.2+: going-out days; older backups have none (the current ones stay).
    if (settings?.spendDays) await q.query('UPDATE users SET spend_days = $1 WHERE id = $2', [settings.spendDays, userId]);
    if (settings?.rollover !== undefined) await q.query('UPDATE users SET rollover = $1 WHERE id = $2', [settings.rollover, userId]);
    if (settings?.mergeRepeats !== undefined) await q.query('UPDATE users SET merge_repeats = $1 WHERE id = $2', [settings.mergeRepeats, userId]);
    // 2.6.0+: accent colour; older backups have none (the current one stays).
    if (settings?.accent) await q.query('UPDATE users SET accent = $1 WHERE id = $2', [settings.accent, userId]);
    // 3.3.0+: theme; older backups have none (the current one stays). 3.4.0: an old backup's accent becomes its theme.
    const theme = settings?.theme ?? (settings?.accent ? ACCENT_THEME[settings.accent] : undefined);
    if (theme) await q.query('UPDATE users SET theme = $1 WHERE id = $2', [theme, userId]);
    for (const table of ['trash', 'merchant_rules', 'import_batches', 'wishes', 'recurring_dismissals', 'account_transfers', 'account_adjustments', 'recurring_rules', 'planned_expenses', 'expenses', 'incomes', 'goal_entries', 'goals', 'loan_entries', 'category_plans', 'month_budgets', 'accounts', 'categories']) {
      await q.query(`DELETE FROM ${table} WHERE user_id = $1`, [userId]);
    }
    const catMap = new Map<number, number>();
    for (const c of t.categories) {
      const r = await q.query('INSERT INTO categories(user_id, name, is_uni, sort, icon, color) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id', [
        userId,
        c.name,
        c.is_uni,
        c.sort,
        c.icon ?? null,
        c.color ?? null,
      ]);
      catMap.set(c.id, r.rows[0].id);
    }
    const cat = (old: number) => {
      const n = catMap.get(old);
      if (n === undefined) throw new HttpError(400, `Restore failed, nothing was changed: unknown category ${old}.`);
      return n;
    };
    // 4.0.0: accounts first; an entry pointing at an account missing from the file just has no account.
    const accMap = new Map<number, number>();
    for (const a of t.accounts) {
      const r = await q.query(
        'INSERT INTO accounts(user_id, name, kind, start_balance, start_date, sort, archived) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
        [userId, a.name, a.kind, a.start_balance, a.start_date, a.sort, a.archived],
      );
      accMap.set(a.id, r.rows[0].id);
    }
    const acc = (old: number | null | undefined) => (old == null ? null : (accMap.get(old) ?? null));
    for (const b of t.month_budgets) {
      await q.query(
        `INSERT INTO month_budgets(user_id, month, income, uni_days, uni_weeks, uni_cost, save_plan, loan_plan, income_account_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [userId, b.month, b.income, b.uni_days, b.uni_weeks, b.uni_cost, b.save_plan, b.loan_plan, acc(b.income_account_id)],
      );
    }
    for (const p of t.category_plans) {
      await q.query('INSERT INTO category_plans(user_id, month, category_id, planned) VALUES ($1, $2, $3, $4)', [
        userId,
        p.month,
        cat(p.category_id),
        p.planned,
      ]);
    }
    const goalMap = new Map<number, number>();
    for (const g of t.goals) {
      const r = await q.query(
        'INSERT INTO goals(user_id, name, target, start_balance, monthly, sort, target_date, ask_payday, payday_done) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id',
        [userId, g.name, g.target, g.start_balance, g.monthly, g.sort, g.target_date ?? null, g.ask_payday, g.payday_done ?? null],
      );
      goalMap.set(g.id, r.rows[0].id);
    }
    for (const e of t.goal_entries) {
      const gid = goalMap.get(e.goal_id);
      if (gid === undefined) throw new HttpError(400, `Restore failed, nothing was changed: unknown goal ${e.goal_id}.`);
      await q.query('INSERT INTO goal_entries(user_id, goal_id, date, type, amount, note, account_id) VALUES ($1, $2, $3, $4, $5, $6, $7)', [
        userId,
        gid,
        e.date,
        e.type,
        e.amount,
        e.note,
        acc(e.account_id),
      ]);
    }
    const expMap = new Map<number, number>();
    for (const e of t.expenses) {
      // Foreign currency only when all three parts are there.
      const fx = e.orig_amount && e.orig_currency && e.fx_rate ? [e.orig_amount, e.orig_currency, e.fx_rate] : [null, null, null];
      const ins = await q.query(
        `INSERT INTO expenses(user_id, date, category_id, description, amount, tags, orig_amount, orig_currency, fx_rate, time_of_day, account_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
        [userId, e.date, cat(e.category_id), e.description, e.amount, e.tags, ...fx, e.time_of_day ?? null, acc(e.account_id)],
      );
      if (e.id !== undefined) expMap.set(e.id, ins.rows[0].id);
    }
    for (const i of t.incomes) {
      await q.query('INSERT INTO incomes(user_id, date, amount, description, account_id) VALUES ($1, $2, $3, $4, $5)', [userId, i.date, i.amount, i.description, acc(i.account_id)]);
    }
    const linked = new Set<number>();
    for (const l of t.loan_entries) {
      // Keep the link to its split expense (each expense has at most one).
      let expenseId: number | null = l.expense_id != null ? (expMap.get(l.expense_id) ?? null) : null;
      if (expenseId !== null && linked.has(expenseId)) expenseId = null;
      if (expenseId !== null) linked.add(expenseId);
      await q.query(
        'INSERT INTO loan_entries(user_id, date, person, direction, kind, amount, note, expense_id, account_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
        [userId, l.date, l.person, l.direction, l.kind, l.amount, l.note, expenseId, acc(l.account_id)],
      );
    }
    const ruleMap = new Map<number, number>();
    for (const r of t.recurring_rules) {
      const end = r.end_date && r.end_date >= r.start_date ? r.end_date : null;
      const ins = await q.query(
        `INSERT INTO recurring_rules(user_id, category_id, amount, description, day_of_month, start_date, end_date, auto_add, paused, account_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
        [userId, cat(r.category_id), r.amount, r.description, r.day_of_month, r.start_date, end, r.auto_add, r.paused, acc(r.account_id)],
      );
      ruleMap.set(r.id, ins.rows[0].id);
    }
    for (const o of t.recurring_done) {
      const rid = ruleMap.get(o.rule_id);
      if (rid === undefined) continue;
      await q.query(
        `INSERT INTO recurring_occurrences(rule_id, due_date, user_id, status) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
        [rid, o.due_date, userId, o.status],
      );
    }
    for (const p of t.planned_expenses) {
      await q.query('INSERT INTO planned_expenses(user_id, category_id, due_date, amount, description, account_id) VALUES ($1, $2, $3, $4, $5, $6)', [
        userId,
        cat(p.category_id),
        p.due_date,
        p.amount,
        p.description,
        acc(p.account_id),
      ]);
    }
    for (const x of t.account_transfers) {
      const from = acc(x.from_account_id);
      const to = acc(x.to_account_id);
      if (from === null || to === null || from === to) continue;
      await q.query('INSERT INTO account_transfers(user_id, from_account_id, to_account_id, amount, date, note) VALUES ($1, $2, $3, $4, $5, $6)', [
        userId, from, to, x.amount, x.date, x.note,
      ]);
    }
    for (const x of t.account_adjustments) {
      const a = acc(x.account_id);
      if (a === null) continue;
      await q.query('INSERT INTO account_adjustments(user_id, account_id, amount, date, note) VALUES ($1, $2, $3, $4, $5)', [userId, a, x.amount, x.date, x.note]);
    }
    for (const w of t.wishes) {
      await q.query('INSERT INTO wishes(user_id, name, price, note, wait_until) VALUES ($1, $2, $3, $4, $5)', [userId, w.name, w.price, w.note, w.wait_until ?? null]);
    }
    for (const d of t.recurring_dismissals) {
      await q.query('INSERT INTO recurring_dismissals(user_id, pattern) VALUES ($1, $2) ON CONFLICT DO NOTHING', [userId, d.pattern.toLowerCase()]);
    }
    // A rule for a category missing from the file is dropped (it would be learned again).
    for (const m of t.merchant_rules) {
      const c = catMap.get(m.category_id);
      if (c === undefined) continue;
      await q.query('INSERT INTO merchant_rules(user_id, pattern, category_id, hits) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [userId, m.pattern, c, m.hits]);
    }
  });
}
