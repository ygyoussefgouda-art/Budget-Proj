import { expect, test, type Page } from '@playwright/test';
import { setUpBudget, sheet, signUpAndSkipTutorial, tab } from './helpers';

/**
 * 4.2.0 (owner: "rework the entire UI", then "build it"): Home's pace bar with "Day d of n", the income split on
 * Budget, the per-month savings bars, the More tiles and the "Looks like it repeats" hint on Expenses.
 * Sea Glass's clear glass is CSS only and is checked by eye.
 */

/** A same-origin API call from the page (session cookie + CSRF header, like the app). */
const call = (page: Page, method: string, path: string, body?: unknown) =>
  page.evaluate(
    async ({ method, path, body }) => {
      const r = await fetch(`/api${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'budget-me' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: r.status, json: await r.json().catch(() => null) };
    },
    { method, path, body },
  );

/** 'YYYY-MM' k months before this one, in the browser's own calendar. */
const monthBack = (k: number) => {
  const d = new Date();
  const m = new Date(d.getFullYear(), d.getMonth() - k, 1);
  return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`;
};

test.describe('4.2.0: reworked screens', () => {
  test.beforeEach(async ({ page }) => {
    await signUpAndSkipTutorial(page);
    await setUpBudget(page); // income 5,000; saving plan 1,000; Food 1,500
  });

  test('Home shows the day of the month; Budget shows where the income goes', async ({ page }) => {
    await tab(page, 'Home').click();
    const band = page.getByText('Your budget left').locator('..');
    await expect(page.locator('.month-facts').getByText(/^Day \d+ of \d+( · (On track|Spending fast))?$/)).toBeVisible();
    await expect(band.getByText(/You can spend [\d,.]+\sEGP a day until/)).toBeVisible();

    await tab(page, 'Budget').click();
    const split = page.locator('.budget-split');
    await expect(split).toContainText(/Where your 5,000\sEGP goes/);
    await expect(split.locator('.split-legend li')).toHaveCount(3);
    await expect(split).toContainText('Category budgets');
    await expect(split).toContainText('Savings & loans');
    await expect(split).toContainText('Not planned yet');
  });

  test('Savings shows a bar per month; More has tiles for accounts and savings', async ({ page }) => {
    const goal = await call(page, 'POST', '/goals', { name: 'Bike', target: 500_000 });
    expect(goal.status).toBeLessThan(300);
    const goalId = goal.json?.id ?? goal.json?.goal?.id;
    expect(goalId).toBeTruthy();
    const dep = await call(page, 'POST', `/goals/${goalId}/entries`, { date: `${monthBack(0)}-01`, deposit: true, amount: 20_000 });
    expect(dep.status).toBeLessThan(300);
    // Written behind the app's back: drop its offline copy (persist.ts) so the reload fetches fresh data
    // instead of restoring the 30-second-fresh cache from before the goal existed.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const req = indexedDB.open('budget-me-cache', 1);
          req.onsuccess = () => {
            const tx = req.result.transaction('client', 'readwrite');
            tx.objectStore('client').delete('query-cache');
            tx.oncomplete = () => { req.result.close(); resolve(); };
          };
          req.onerror = () => resolve();
        }),
    );
    await page.reload();

    await tab(page, 'More').click();
    const tiles = page.locator('.more-tiles');
    await expect(tiles.locator('.more-tile')).toHaveCount(2);
    await expect(tiles).toContainText('Add an account');
    await expect(tiles).toContainText('1 goal');

    await page.locator('.more-list').getByRole('link', { name: /^Savings/ }).click();
    const months = page.locator('.saved-months');
    await expect(months).toContainText(/Saved each month in \d{4}/);
    await expect(months.locator('.saved-month.has')).toHaveCount(1);
  });

  test('an expense that repeats gets a hint on Expenses that opens Recurring', async ({ page }) => {
    const state = await call(page, 'GET', `/state?month=${monthBack(0)}`);
    const food = state.json.categories.find((c: { name: string }) => c.name === 'Food').id;
    for (const k of [0, 1, 2]) {
      expect((await call(page, 'POST', '/expenses?force=1', { date: `${monthBack(k)}-01`, categoryId: food, amount: 30_000, description: 'Gym' })).status).toBeLessThan(300);
    }
    await page.reload();
    await tab(page, 'Expenses').click();
    const nudge = page.locator('.nudge');
    await expect(nudge).toContainText('Looks like it repeats');
    await expect(nudge).toContainText('Gym · In 3 of the last 4 months');
    await nudge.click();
    await expect(sheet(page, 'Recurring expenses').locator('.repeat-item', { hasText: 'Gym' })).toBeVisible();
  });
});
