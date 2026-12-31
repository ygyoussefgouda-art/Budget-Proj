import { expect, test, type Page } from '@playwright/test';
import { setUpBudget, sheet, signUpAndSkipTutorial, tab } from './helpers';

/**
 * 4.1.5 (owner: "do goals with a date, spot repeating payments, can i afford it"):
 * a goal with a "Reach it by" date, the "Looks like it repeats" suggestion in Recurring, and "Can I afford it?" (the Wishlist until 6.1.0).
 * The maths is covered by web unit tests and server tests; this checks the screens.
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

test.describe('4.1.5: goal dates, repeating payments, wishlist', () => {
  test.beforeEach(async ({ page }) => {
    await signUpAndSkipTutorial(page);
    await setUpBudget(page); // income 5,000; saving plan 1,000; Food 1,500
  });

  test('a goal with a date says how much to put in each month', async ({ page }) => {
    await tab(page, 'Savings').click();
    await page.getByRole('button', { name: 'Add a goal' }).click();
    const s = sheet(page, 'New savings goal');
    await s.getByLabel('Saving for').fill('Laptop');
    await s.getByLabel('Target amount').fill('12000');
    const d = new Date();
    const by = new Date(d.getFullYear() + 1, d.getMonth(), 15);
    await s.getByLabel('Reach it by (optional)').fill(`${by.getFullYear()}-${String(by.getMonth() + 1).padStart(2, '0')}-15`);
    await s.getByRole('button', { name: 'Save' }).click();
    await expect(s).toHaveCount(0);
    await expect(page.locator('.by-date').first()).toContainText(/By .+: put .+ a month/);
  });

  test('an expense paid every month is offered as recurring, and "Not recurring" hides it', async ({ page }) => {
    const state = await call(page, 'GET', `/state?month=${monthBack(0)}`);
    const food = state.json.categories.find((c: { name: string }) => c.name === 'Food').id;
    for (const k of [0, 1, 2]) {
      expect((await call(page, 'POST', '/expenses?force=1', { date: `${monthBack(k)}-01`, categoryId: food, amount: 30_000, description: 'Gym' })).status).toBeLessThan(300);
    }
    await page.reload();
    await tab(page, 'Expenses').click();
    const chip = page.getByRole('button', { name: 'Recurring expenses' });
    await expect(chip.locator('.head-dot')).toBeVisible();
    await chip.click();
    const rec = sheet(page, 'Recurring expenses');
    const item = rec.locator('.repeat-item', { hasText: 'Gym' });
    await expect(item).toContainText('In 3 of the last 4 months');
    // Make it recurring opens the rule form filled in
    await item.getByRole('button', { name: 'Make it recurring' }).click();
    await expect(rec.getByLabel('What for? (optional)')).toHaveValue('Gym');
    await expect(rec.getByLabel('Amount')).toHaveValue('300');
    await rec.locator('.back-link').click();
    // "Not recurring" hides it for good
    await rec.locator('.repeat-item', { hasText: 'Gym' }).getByRole('button', { name: 'Not recurring' }).click();
    await expect(rec.locator('.repeat-item')).toHaveCount(0);
    await rec.getByRole('button', { name: 'Close' }).click();
    await expect(chip.locator('.head-dot')).toHaveCount(0);
  });

  test('can I afford it: the answer as you type, keep for later, bought it, save for it', async ({ page }) => {
    test.setTimeout(120_000);
    // The wishlist became this page in 6.1.0: what was on it is still there
    await call(page, 'POST', '/wishes', { name: 'Book', price: 10_000 });
    const soon = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
    await call(page, 'POST', '/wishes', { name: 'Headphones', price: 20_000, waitUntil: soon });
    await tab(page, 'More').click();
    await page.locator('.more-list').getByRole('link', { name: /^Can I afford it/ }).click();
    await expect(page.getByRole('heading', { name: 'Can I afford it?', level: 1 })).toBeVisible();

    const price = page.getByLabel('How much is it?');
    const tank = page.locator('.afford-tank');
    await expect(tank).toContainText('left this month');
    await price.fill('100');
    await expect(tank).toContainText('Yes, you can');
    await expect(tank).toContainText('left after');
    await expect(page.getByText(/(a day until .*|for today), instead of/)).toBeVisible();
    await price.fill('90000');
    await expect(tank).toContainText('Not right now');
    await expect(tank).toContainText('more than you have left this month');
    await expect(page.getByText(/About \d+ months of your saving plan\./)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Bought it' })).toHaveCount(0);

    // Keep this price for later: it needs a name, and joins the list
    await page.getByRole('button', { name: 'Keep for later' }).click();
    const s = sheet(page, 'Keep for later');
    await expect(s.getByLabel('Price')).toHaveValue('90,000');
    await s.getByLabel('What is it?').fill('Bike');
    await s.getByRole('button', { name: 'Save' }).click();
    await expect(s).toHaveCount(0);
    const row = (name: string) => page.locator('.wish', { hasText: name }).getByRole('button');
    await expect(row('Bike')).toContainText('Not right now');

    // Still thinking it over: no "Bought it" until the wait is over
    await expect(row('Headphones')).toContainText('Decide on');
    await row('Headphones').click();
    await expect(tank).toContainText('Headphones');
    await expect(page.getByText(/Thinking it over until/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Bought it' })).toHaveCount(0);

    // Bought it: Add expense filled in; saving it takes it off the list
    await row('Book').click();
    await expect(price).toHaveValue('100');
    await page.getByRole('button', { name: 'Bought it' }).click();
    const exp = sheet(page, 'Add expense');
    await expect(exp.getByLabel('Amount')).toHaveValue('100');
    await expect(exp.getByLabel('What for? (optional)')).toHaveValue('Book');
    await exp.getByRole('button', { name: 'Add expense' }).click();
    await expect(exp).toHaveCount(0);
    await expect(row('Book')).toHaveCount(0);

    // Save for it: becomes a savings goal
    await row('Bike').click();
    await page.getByRole('button', { name: 'Save for it' }).click();
    await expect(page.getByRole('heading', { name: 'Bike', level: 1 })).toBeVisible();
    await expect(page.getByText('Target 90,000 EGP')).toBeVisible();
    expect((await call(page, 'GET', '/wishes')).json.wishes.map((w: { name: string }) => w.name)).toEqual(['Headphones']);

    // A price with no name asks for one first
    await page.goto('/wishlist');
    await page.getByLabel('How much is it?').fill('5000');
    await page.getByRole('button', { name: 'Save for it' }).click();
    const g = sheet(page, 'Save for it');
    await g.getByLabel('What is it?').fill('Camera');
    await g.getByRole('button', { name: 'Save for it' }).click();
    await expect(page.getByRole('heading', { name: 'Camera', level: 1 })).toBeVisible();
  });
});
