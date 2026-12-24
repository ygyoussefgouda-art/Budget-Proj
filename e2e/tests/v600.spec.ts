import { expect, test, type Page } from '@playwright/test';
import { setUpBudget, sheet, signUpAndSkipTutorial, tab } from './helpers';

/** 6.0.0 (owner's picks): Home's water on Expenses (seven glasses), Budget and More (tanks) and the sign-in screen. */
const add = (page: Page, daysAgo: number, amount: number, description: string) =>
  page.evaluate(
    async ({ daysAgo, amount, description }) => {
      const headers = { 'Content-Type': 'application/json', 'X-Requested-With': 'budget-me' };
      const d = new Date();
      d.setDate(d.getDate() - daysAgo);
      const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const state = await (await fetch(`/api/state?month=${date.slice(0, 7)}`)).json();
      const categoryId = state.categories.find((c: { name: string }) => c.name === 'Food').id;
      const r = await fetch('/api/expenses?force=1', { method: 'POST', headers, body: JSON.stringify({ date, categoryId, amount, description }) });
      if (!r.ok) throw new Error(String(r.status));
    },
    { daysAgo, amount, description },
  );
const levelOf = (page: Page, sel: string) =>
  page.locator(sel).evaluate((el) => {
    const box = el.closest('.goal-tank')!.getBoundingClientRect();
    return 1 - (el.getBoundingClientRect().top - box.top) / box.height;
  });

test('seven glasses: each holds a day, a tap shows only that day, another tap the month', async ({ page }) => {
  await signUpAndSkipTutorial(page);
  await setUpBudget(page);
  await add(page, 0, 4_000, 'Lunch');
  await add(page, 1, 20_000, 'Groceries');
  await add(page, 1, 0 + 1_000, 'Snack');
  await tab(page, 'Expenses').click();

  const glasses = page.getByRole('group', { name: 'The last seven days' }).getByRole('button');
  await expect(glasses).toHaveCount(7);
  await expect(glasses.last()).toHaveAccessibleName(/^Today: 40\sEGP spent$/);
  await expect(glasses.nth(5)).toContainText('210');
  await expect(glasses.first()).toHaveAccessibleName(/ 0\sEGP spent$/);
  // The biggest day is full, today's is measured against it
  await expect.poll(() => levelOf(page, '.glass:nth-child(6) .goal-water')).toBeGreaterThan(0.95);
  await expect.poll(() => levelOf(page, '.glass:nth-child(7) .goal-water')).toBeLessThan(0.45);

  await glasses.nth(5).click();
  await expect(glasses.nth(5)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.list-item')).toHaveCount(2);
  await expect(page.locator('.exp-sum')).toContainText(/210\sEGP/);
  await expect(page.locator('.exp-sum')).toContainText('Spent on');
  await glasses.first().click(); // nothing that day
  await expect(page.getByText('Nothing spent on this day.')).toBeVisible();
  await page.getByRole('button', { name: 'Whole month' }).click();
  await expect(glasses.first()).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.list-item', { hasText: 'Lunch' })).toHaveCount(1);

  // The glasses follow the search, and there are none for all time
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByLabel('Search expenses')).toBeFocused();
  await page.getByLabel('Search expenses').fill('snack');
  await expect(glasses.nth(5)).toContainText('10');
  await expect(glasses.last()).toHaveAccessibleName(/^Today: 0\sEGP spent$/);
  await page.getByRole('button', { name: 'Filters' }).click();
  await page.getByRole('button', { name: 'All time' }).click();
  await expect(page.locator('.glass')).toHaveCount(0);
});

test('Budget tanks drop as you spend, an overspent one is empty, and each opens its expenses', async ({ page }) => {
  await signUpAndSkipTutorial(page);
  await setUpBudget(page);
  const food = page.locator('.tank', { hasText: 'Food' });
  await expect(food).toContainText(/1,500\sEGP left/);
  await expect.poll(() => levelOf(page, '.tank:has-text("Food") .goal-water')).toBeGreaterThan(0.95);

  await tab(page, 'Expenses').click();
  await page.getByRole('button', { name: 'Add an expense' }).click();
  const f = sheet(page, 'Add expense');
  await f.getByLabel('Amount').fill('1600');
  await f.getByLabel('Category').selectOption({ label: 'Food' });
  await f.getByRole('button', { name: 'Add expense' }).click();
  await expect(f).toHaveCount(0);
  await tab(page, 'Budget').click();
  await expect(food).toHaveClass(/is-over/);
  await expect(food).toContainText(/100\sEGP over/);
  await expect.poll(() => levelOf(page, '.tank:has-text("Food") .goal-water')).toBeLessThan(0.01);

  await food.click();
  await sheet(page, 'Edit category').getByRole('button', { name: 'See its expenses' }).click();
  await expect(page).toHaveURL(/\/expenses$/);
  await expect(page.getByRole('button', { name: 'Food', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

for (const lang of ['en', 'ar']) {
  test(`sign in: the water rises with the form and never covers it (${lang})`, async ({ page }) => {
    await page.goto('/');
    await page.locator('.lang-switch select').selectOption(lang);
    const top = () => page.locator('.login-sea .tide-water').evaluate((el) => Math.round(el.getBoundingClientRect().top - el.parentElement!.getBoundingClientRect().top));
    await page.waitForTimeout(1000);
    const empty = await top();
    await page.locator('input[autocomplete=username]').fill('someone');
    await page.waitForTimeout(1000);
    const half = await top();
    expect(half).toBeLessThan(empty - 10);
    await page.locator('input[type=password]').fill('something');
    await page.waitForTimeout(1000);
    expect(await top()).toBeLessThan(half - 10);

    // The words stand in the water, and the form ends above it, also on the longer Create account form
    for (const step of ['signin', 'signup']) {
      if (step === 'signup') {
        await page.locator('.login-shore .link-btn').first().click();
        await page.waitForTimeout(800); // the water draws back over the longer form
      }
      const box = await page.evaluate(() => {
        const r = (s: string) => document.querySelector(s)!.getBoundingClientRect();
        return { form: r('.login-card').bottom, sea: r('.login-sea').top, water: r('.login-sea .tide-water').top, words: r('.login-shore').top, side: document.documentElement.scrollWidth - innerWidth };
      });
      expect(box.form).toBeLessThanOrEqual(box.sea);
      expect(box.words).toBeGreaterThan(box.water + 20);
      expect(box.side).toBeLessThanOrEqual(0);
    }
  });
}

test('it all moves: a tank glides to its new level, a new month slides in, filters fold; and none of it with reduced motion', async ({ page }) => {
  await signUpAndSkipTutorial(page);
  await setUpBudget(page);
  const water = page.locator('.tank:has-text("Food") .goal-water');
  await expect(water).toHaveCSS('animation-name', 'water-out');
  await expect(water).toHaveCSS('transition-duration', '0.8s');
  await page.waitForTimeout(1500);

  // The month's arrows stand in the header, but it is the page under it that slides
  const slid = () =>
    page.evaluate(async () => {
      document.querySelector<HTMLElement>('.month-bar .icon-btn')!.click();
      for (let i = 0; i < 300; i++) {
        await new Promise(requestAnimationFrame);
        if (document.querySelector('.tanks')!.getAnimations().length) return true;
      }
      return false;
    });
  expect(await slid()).toBe(true);
  await page.getByRole('button', { name: 'Next month' }).click();

  // The tank opens into its sheet, and its words wait until the sheet is gone
  const food = page.locator('.tank', { hasText: 'Food' });
  await expect(food).toContainText(/1,500\sEGP left/);
  await food.click();
  const f = sheet(page, 'Edit category');
  await f.getByLabel(/Monthly budget/).fill('900');
  await f.getByRole('button', { name: 'Save' }).click();
  await expect(f).toHaveCount(0);
  await expect(food).toContainText(/900\sEGP left/);

  await tab(page, 'Expenses').click();
  const filters = page.getByRole('button', { name: 'Filters' });
  await filters.click();
  await expect(page.getByRole('button', { name: 'All time' })).toBeVisible();
  await filters.click();
  await filters.click(); // changed my mind half way: open again
  await page.waitForTimeout(600);
  await expect(page.getByRole('button', { name: 'All time' })).toBeVisible();
  await filters.click();
  await expect(page.locator('.filters')).toHaveCount(0);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await filters.click();
  await expect(page.getByRole('button', { name: 'All time' })).toBeVisible();
  await expect(page.locator('.glass .goal-water').first()).toHaveCSS('animation-name', 'none');
  await tab(page, 'Budget').click();
  await expect(water).toHaveCSS('animation-name', 'none');
  await expect(water).toHaveCSS('transition-property', 'none');
});
