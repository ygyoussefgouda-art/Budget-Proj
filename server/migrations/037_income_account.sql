-- 5.7.1: accounts are required and Home shows all your money, so the monthly income has to land in one. Budget months
-- that have not started yet get the account new months get (see ensureMonth in repo.ts). Months that already started
-- stay as they are, so nobody's balance changes today.
UPDATE month_budgets b
   SET income_account_id = (SELECT a.id FROM accounts a WHERE a.user_id = b.user_id AND NOT a.archived
                             ORDER BY (a.kind = 'bank') DESC, a.sort, a.id LIMIT 1)
  FROM users u
 WHERE u.id = b.user_id AND b.income_account_id IS NULL
   AND ((b.month || '-01')::date + (u.month_start_day::int - 1)) > current_date;
