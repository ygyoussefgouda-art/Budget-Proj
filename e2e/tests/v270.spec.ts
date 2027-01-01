import { expect, test, type Page } from '@playwright/test';
import { isFirstOfMonth, setUpBudget, sheet, signUpAndSkipTutorial, tab } from './helpers';

/** A same-origin API call from the page (the session cookie and the CSRF header, like the app). */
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

test.describe('2.7.0: moments', () => {
  test.beforeEach(async ({ page }) => {
    await signUpAndSkipTutorial(page, undefined, { Cash: isFirstOfMonth() ? '0' : '5000' }); // the same as the month's income
  });

  test('a new expense says what was added, with Undo, and Home counts to the new number', async ({ page }) => {
    await setUpBudget(page); // income 5,000
    await tab(page, 'Home').click();
    const left = page.locator('.tide .hero-value');
    await expect(left).toContainText('5,000');

    await page.getByRole('button', { name: 'New expense' }).click();
    const f = sheet(page, 'Add expense');
    await f.getByLabel('Category').selectOption({ label: 'Food' });
    await f.getByLabel('Amount').fill('85');
    await f.getByLabel(/What for/).fill('Koshary');
    await f.getByRole('button', { name: 'Add expense' }).click();
    await expect(f).toHaveCount(0);

    const toast = page.locator('.toast', { hasText: /Koshary · 85\sEGP added/ });
    await expect(toast).toBeVisible();
    await expect(left).toContainText('4,915'); // counted down to the exact amount
    await toast.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByText('Expense removed.')).toBeVisible();
    await expect(left).toContainText('5,000');
  });

  test('reaching a savings goal opens its moment once, never again for that goal', async ({ page }) => {
    await tab(page, 'Savings').click();
    await page.getByRole('button', { name: 'Add a goal' }).click();
    const g = sheet(page, 'New savings goal');
    await g.getByLabel('Saving for').fill('Laptop');
    await g.getByLabel('Target amount').fill('100');
    await g.getByRole('button', { name: 'Save' }).click();
    await expect(g).toHaveCount(0);
    await page.getByRole('button', { name: 'Open Laptop' }).click();

    const deposit = async (amount: string) => {
      await page.getByRole('button', { name: 'Put money in' }).first().click();
      const s = sheet(page, 'Add to savings');
      await s.getByLabel('Amount').fill(amount);
      await s.getByRole('button', { name: 'Save' }).click();
      await expect(s).toHaveCount(0);
    };
    await deposit('60'); // not there yet: no moment
    await expect(sheet(page, 'Goal reached')).toHaveCount(0);
    await deposit('40');
    const moment = sheet(page, 'Goal reached');
    await expect(moment).toBeVisible();
    await expect(moment).toContainText(/You saved\s*100\sEGP/);
    await expect(moment).toContainText('for Laptop');
    await moment.getByRole('button', { name: 'Done' }).click();
    await expect(moment).toHaveCount(0);

    // Below the target and back over it: it was already celebrated
    await page.getByRole('button', { name: 'Take out', exact: true }).click();
    const w = sheet(page, 'Add to savings');
    await w.getByLabel('Amount').fill('10');
    await w.getByRole('button', { name: 'Save' }).click();
    await expect(w).toHaveCount(0);
    await deposit('10');
    await expect(sheet(page, 'Goal reached')).toHaveCount(0);
  });

  test('a loan paid back in full is noted and folds into Settled', async ({ page }) => {
    await tab(page, 'Loans').click();
    await page.getByRole('button', { name: 'Add money you borrowed' }).click();
    let l = sheet(page, 'Add loan entry');
    await l.getByLabel('Lender').fill('Sara');
    await l.getByLabel('Amount').fill('300');
    await l.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(l).toHaveCount(0);
    await expect(page.locator('.settled-list')).toHaveCount(0);

    await page.getByRole('button', { name: 'Add a loan entry' }).click();
    l = sheet(page, 'Add loan entry');
    await l.getByRole('tab', { name: 'I paid back' }).click();
    await l.getByLabel('Lender').fill('Sara');
    await l.getByLabel('Amount').fill('300');
    await l.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(l).toHaveCount(0);

    await expect(page.locator('.toast', { hasText: 'All paid back to Sara.' })).toBeVisible();
    await expect(page.getByText('Everything you borrowed is paid back.')).toBeVisible();
    const settled = page.locator('.settled-list');
    await expect(settled.locator('summary')).toContainText('Settled');
    await settled.locator('summary').click();
    await expect(settled.locator('.list-item', { hasText: 'Sara' })).toContainText(/Paid back · /);
  });

  test('a new month opens a one-time look back at the last one', async ({ page }) => {
    const now = new Date();
    const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 15);
    const prev = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
    // Last month: 2,000 in, 1,200 spent on Food
    expect((await call(page, 'PUT', `/budget/${prev}`, { income: 200000, uniDays: 0, uniWeeks: 0, uniCost: 0, savePlan: 0, loanPlan: 0 })).status).toBe(200);
    const cat = await call(page, 'POST', '/categories', { name: 'Food', planned: 150000, month: prev });
    expect((await call(page, 'POST', '/expenses?force=1', { date: `${prev}-15`, categoryId: cat.json.id, amount: 120000 })).status).toBeLessThan(300);
    // Sign-up already landed on Home with nothing to look back on; forget that so the month can be shown
    await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('bm-wrapup')).forEach((k) => localStorage.removeItem(k)));
    await page.goto('/');

    const wrap = page.getByRole('dialog', { name: /How .* went/ });
    await expect(wrap).toBeVisible();
    await expect(wrap).toContainText(/800\sEGP\s*under budget/);
    await expect(wrap).toContainText(/Most went to Food: 1,200\sEGP/);
    await wrap.getByRole('button', { name: /^On to / }).click();
    await expect(wrap).toHaveCount(0);

    await page.reload(); // once only
    await expect(page.locator('.tide, .first-step').first()).toBeVisible();
    await expect(page.getByRole('dialog', { name: /How .* went/ })).toHaveCount(0);
  });
});
