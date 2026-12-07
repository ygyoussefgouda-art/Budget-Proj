import { expect, test, type Page } from '@playwright/test';
import { setUpBudget, sheet, signUpAndSkipTutorial, tab } from './helpers';

/**
 * 4.1.5 (owner: "do goals with a date, spot repeating payments, can i afford it"):
 * a goal with a "Reach it by" date, the "Looks like it repeats" suggestion in Recurring, and the Wishlist.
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
    await page.getByRole('button', { name: 'Add a savings goal' }).click();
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

  test('wishlist: can I afford it, bought it, save for it', async ({ page }) => {
    test.setTimeout(120_000);
    await tab(page, 'More').click();
    await page.locator('.more-list').getByRole('link', { name: /^Wishlist/ }).click();
    await expect(page.getByRole('heading', { name: 'Wishlist', level: 1 })).toBeVisible();

    const add = async (name: string, price: string, wait: string) => {
      await page.getByRole('button', { name: 'Add something you want' }).click();
      const s = sheet(page, 'Something you want');
      await s.getByLabel('What do you want?').fill(name);
      await s.getByLabel('Price').fill(price);
      await s.getByRole('tab', { name: wait }).click();
      await s.getByRole('button', { name: 'Save' }).click();
      await expect(s).toHaveCount(0);
    };
    await add('Book', '100', 'No wait');
    await add('Bike', '90000', 'No wait');
    await add('Headphones', '200', '1 week');

    const card = (name: string) => page.locator('.wish-item', { hasText: name });
    await expect(card('Book')).toContainText('You can buy it now.');
    await expect(card('Bike')).toContainText('more than you have left this month.');
    await expect(card('Bike')).toContainText(/About \d+ months of your saving plan\./);
    // Waiting: no "Bought it" until the wait is over
    await expect(card('Headphones')).toContainText('Thinking it over until');
    await expect(card('Headphones').getByRole('button', { name: 'Bought it' })).toHaveCount(0);

    // Bought it: Add expense filled in; saving it takes the wish off the list
    await card('Book').getByRole('button', { name: 'Bought it' }).click();
    const exp = sheet(page, 'Add expense');
    await expect(exp.getByLabel('Amount')).toHaveValue('100');
    await expect(exp.getByLabel('What for? (optional)')).toHaveValue('Book');
    await exp.getByRole('button', { name: 'Add expense' }).click();
    await expect(exp).toHaveCount(0);
    await expect(card('Book')).toHaveCount(0);

    // Save for it: becomes a savings goal
    await card('Bike').getByRole('button', { name: 'Save for it' }).click();
    await expect(page.getByRole('heading', { name: 'Bike', level: 1 })).toBeVisible();
    await expect(page.getByText('Target 90,000 EGP')).toBeVisible();
    const left = await call(page, 'GET', '/wishes');
    expect(left.json.wishes.map((w: { name: string }) => w.name)).toEqual(['Headphones']);
  });
});
