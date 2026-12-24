/** 6.1.0 (owner's pick, "what will be left"): what stays of this month's money after each planned day. Minor units. */
export function planSteps(left: number, plans: { date: string; amount: number }[]): { date: string; left: number }[] {
  const byDay = new Map<string, number>();
  for (const p of plans) byDay.set(p.date, (byDay.get(p.date) ?? 0) + p.amount);
  let now = left;
  return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, amount]) => ({ date, left: (now -= amount) }));
}
