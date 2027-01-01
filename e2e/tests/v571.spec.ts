import { expect, test } from '@playwright/test';
import { isFirstOfMonth, newUsername, PASSWORD, emailFor, setUpAccounts, setUpBudget, sheet, tab } from './helpers';

/** 5.7.1 (owner): the money in the accounts leads Home, and accounts are required. */
test('accounts come first: setup, all your money as the big number, entries always use an account', async ({ page }, info) => {
  test.skip(isFirstOfMonth(), 'the income also lands today (isFirstOfMonth)');
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });
  const user = newUsername();
  await page.goto('/');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Email').fill(emailFor(user));
  await page.getByLabel('Username').fill(user);
  await page.getByLabel(/^Password/).fill(PASSWORD);
  await page.getByLabel('Repeat password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();

  // Nothing but the setup: no tabs, and no way past it with nothing filled in, not even by address.
  await expect(page.getByRole('heading', { name: 'Where is your money?' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Fill in at least one.')).toBeVisible();
  await page.goto('/expenses');
  await expect(page.getByRole('heading', { name: 'Where is your money?' })).toBeVisible();
  await shot('setup');
  await setUpAccounts(page, { Bank: '3000', Cash: '1000' });
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Before any budget: the money is already the big number.
  await tab(page, 'Home').click();
  const top = page.getByRole('region', { name: 'Total money' });
  await expect(top.locator('.tide-n')).toHaveText(/4,000\s*EGP/);
  await shot('home-new');

  await setUpBudget(page);
  await tab(page, 'Home').click();
  await expect(top.locator('.tide-n')).toHaveText(/4,000\s*EGP/);
  await expect(top).toContainText(/Your budget left: 5,000\sEGP/);

  // A new expense has to come out of an account, and moves both numbers.
  await page.getByRole('button', { name: 'New expense' }).click();
  const add = sheet(page, 'Add expense');
  await expect(add.getByRole('group', { name: 'Paid from' }).getByRole('button')).toHaveText(['Bank', 'Cash']);
  await expect(add.getByRole('button', { name: 'No account' })).toHaveCount(0);
  await add.getByLabel(/^Amount/).first().fill('250');
  await add.getByRole('button', { name: /^Add expense/ }).click();
  await expect(add).toHaveCount(0);
  await expect(top.locator('.tide-n')).toHaveText(/3,750\s*EGP/);
  await expect(top).toContainText(/Your budget left: 4,750\sEGP/);
  await page.waitForTimeout(1200);
  await shot('home');
  const accounts = page.getByRole('region', { name: 'Accounts' });
  await expect(accounts).toContainText(/2,750\sEGP/);
  await accounts.scrollIntoViewIfNeeded();
  await shot('accounts');

  // Another month has no "money today": it shows its own budget.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole('button', { name: 'Previous month' }).click();
  await expect(page.getByRole('region', { name: 'Total money' })).toHaveCount(0);

  // Arabic, right to left
  await page.evaluate(() => localStorage.setItem('bm-lang', 'ar'));
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('.tide-left')).toContainText('اللي فاضل من ميزانيتك');
  await page.waitForTimeout(800);
  await shot('home-ar');
});
