import type { Queryable } from './db.js';
import { HttpError } from './http.js';

/** Generous per-account caps so one account cannot grow the database without bound. */
export const LIMITS = {
  categories: 200,
  goals: 200,
  expenses: 50_000,
  goal_entries: 50_000,
  loan_entries: 20_000,
  recurring_rules: 100,
  planned_expenses: 200, // 3.11.0: counts answered plans too, so the history can't grow without bound
  incomes: 20_000,
  accounts: 20, // 4.0.0
  account_transfers: 20_000,
  account_adjustments: 5_000,
  wishes: 200, // 4.1.5
  recurring_dismissals: 500,
  merchant_rules: 2_000, // 4.2.2
  import_batches: 500,
} as const;

/** 3.0.0 groups (docs/PLAN-3.0.md): checked in groups.ts, since group rows aren't owned by one account. */
export const GROUP_LIMITS = {
  groupsPerAccount: 20, // groups you're in (or invited to)
  membersPerGroup: 20, // active + invited
  expensesPerGroup: 5_000,
  openInvitesPerGroup: 10,
  billsPerGroup: 20, // 3.2.0 repeating shared bills
} as const;

export async function underLimit(q: Queryable, table: keyof typeof LIMITS, u: number, adding = 1) {
  const n = (await q.query(`SELECT COUNT(*)::int AS n FROM ${table} WHERE user_id = $1`, [u])).rows[0].n as number;
  if (n + adding > LIMITS[table]) throw new HttpError(409, 'You have reached the limit for this kind of item.', 'limit');
}
