import { expect, test, type Page } from '@playwright/test';
import { setUpBudget, sheet, signUpAndSkipTutorial, tab } from './helpers';

/** The tide (owner's pick): Home's water stands at the share of the income left, and Add expense shows it before saving. */

/** How far down the water has gone, in pixels. */
const waterTop = (page: Page, within: string) =>
  page.locator(`${within} .tide-water`).evaluate((el) => new DOMMatrix((el as HTMLElement).style.transform).m42);

const add = async (page: Page, amount: string) => {
  await page.getByRole('button', { name: 'New expense' }).click();
  const f = sheet(page, 'Add expense');
  await f.getByLabel('Category').selectOption({ label: 'Food' });
  await f.getByLabel('Amount').fill(amount);
  return f;
};

test.describe('the tide', () => {
  test.beforeEach(async ({ page }) => {
    await signUpAndSkipTutorial(page);
    await setUpBudget(page); // income 5,000
    await tab(page, 'Home').click();
  });

  test('the water falls with an expense, and Add expense shows where it will stand first', async ({ page }) => {
    const home = page.locator('.tide');
    await expect(home.getByRole('img', { name: '100% of your income left' })).toBeVisible();
    const before = await waterTop(page, '.tide');

    const f = await add(page, '2000');
    const preview = f.locator('.tide-sea');
    await expect(preview).toContainText(/3,000\sEGP/);
    await expect(preview).toContainText('left after this');
    // A plan spends nothing yet, so there is no "after this" to show
    await f.getByText('Plan', { exact: true }).click();
    await expect(preview).toHaveCount(0);
    await f.getByText('Spent', { exact: true }).click();
    await expect(preview).toBeVisible();
    await f.getByRole('button', { name: 'Add expense' }).click();
    await expect(f).toHaveCount(0);

    await expect(home.getByRole('img', { name: '60% of your income left' })).toBeVisible();
    expect(await waterTop(page, '.tide')).toBeGreaterThan(before);
    await expect(home).toContainText('Even pace');
  });

  test('over budget, the water is gone and the words say so', async ({ page }) => {
    const f = await add(page, '5400');
    await expect(f.locator('.tide-sea')).toContainText('over this month');
    await f.getByRole('button', { name: 'Add expense' }).click();
    const home = page.locator('.tide');
    await expect(home.getByRole('img', { name: '0% of your income left' })).toBeVisible();
    await expect(home).toContainText(/400\sEGP/);
    await expect(home).toContainText('over this month');
    await expect(home).not.toContainText('You can spend');
  });

  test('Expenses is a ledger: the day in the margin, its total beside it', async ({ page }) => {
    for (const n of ['85', '40']) {
      const f = await add(page, n);
      await f.getByLabel(/What for/).fill(`Snack ${n}`);
      await f.getByRole('button', { name: 'Add expense' }).click();
      await expect(f).toHaveCount(0);
    }
    await tab(page, 'Expenses').click();
    const day = page.getByRole('region', { name: 'Today' });
    await expect(day.locator('.day-mark strong')).toHaveText(String(new Date().getDate()));
    await expect(day.locator('.day-sum')).toContainText(/Today\s*125\sEGP/);
    await expect(day.locator('.list-item')).toHaveCount(2);
  });
});
