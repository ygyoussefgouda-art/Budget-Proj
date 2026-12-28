import { expect, test, type Page } from '@playwright/test';
import { newPhonePage, PASSWORD, sheet, signIn, signUpAndSkipTutorial, tab, settingsArea, setUpAccounts } from './helpers';

const OWNER_PASSWORD = 'e2e-owner-pass-123'; // set for the test server in playwright.config.ts

async function openAdminAsOwner(page: Page) {
  await signIn(page, 'owner', OWNER_PASSWORD);
  // 5.7.1: the owner's first ever sign-in asks where the money is; later ones don't.
  const where = page.getByRole('heading', { name: 'Where is your money?' });
  await expect(where.or(page.getByRole('dialog', { name: /Welcome to Masrofy/ }))).toBeVisible();
  if (await where.isVisible()) await setUpAccounts(page);
  // First sign-in on this (fresh) browser: the tutorial opens; skip it.
  await expect(page.getByRole('dialog', { name: /Welcome to Masrofy/ })).toBeVisible();
  await page.getByRole('button', { name: 'Skip' }).click();
  await tab(page, 'Home').click();
  await tab(page, 'Settings').click();
  await settingsArea(page, 'Help and about');
  await page.getByRole('button', { name: 'Open the admin page' }).click();
  await expect(page.getByRole('heading', { name: 'Users' })).toBeVisible();
}

test.describe('phase 5: admin page and password reset', () => {
  test('forgot password: the admin makes a one-time code, the user picks a new password', async ({ page, browser }) => {
    const { ctx, page: phone } = await newPhonePage(browser);
    const name = await signUpAndSkipTutorial(phone);

    await openAdminAsOwner(page);
    await page.locator('.admin-user', { hasText: name }).click(); // 6.1.6: a person's row opens what can be done
    await sheet(page, name).getByRole('button', { name: 'Password reset code' }).click();
    const codeSheet = sheet(page, 'Password reset code');
    // A reset code lets someone into that account, so the admin confirms with their own password (0.6.1).
    await codeSheet.getByLabel('Your password').fill(OWNER_PASSWORD);
    await codeSheet.getByRole('button', { name: 'Make code' }).click();
    const code = (await codeSheet.locator('.reset-code').innerText()).trim();
    expect(code).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    await page.keyboard.press('Escape');

    // On the user's phone: sign out, then "Forgot password?"
    await tab(phone, 'Home').click();
    await tab(phone, 'Settings').click();
    await settingsArea(phone, 'Account and security');
    await phone.getByRole('button', { name: 'Sign out', exact: true }).click();
    await phone.getByRole('button', { name: 'Forgot password?' }).click();
    await phone.getByRole('button', { name: 'I already have a code' }).click(); // the code came from the admin, not by email
    await phone.getByLabel('Username').fill(name);
    await phone.getByLabel('Reset code').fill(code.toLowerCase());
    await phone.getByLabel(/^New password/).fill('My-new-password-1');
    await phone.getByLabel('Repeat password').fill('My-new-password-1');
    await phone.getByRole('button', { name: 'Set new password' }).click();
    await expect(phone.getByText('Password changed. Sign in with your new password.')).toBeVisible();
    await expect(phone.getByLabel('Username')).toHaveValue(name);

    // The old password no longer works, the new one does
    await phone.getByLabel(/^Password/).fill(PASSWORD);
    await phone.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(phone.getByText('Wrong username or password.')).toBeVisible();
    await phone.getByLabel(/^Password/).fill('My-new-password-1');
    await phone.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(phone.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await ctx.close();

    await page.reload();
    const log = page.locator('.audit-row');
    await expect(log.filter({ hasText: `owner made a password reset code for "${name}"` })).toHaveCount(1);
    await expect(log.filter({ hasText: `"${name}" chose a new password with a reset code` })).toHaveCount(1);
  });

  test('remove an account: type its name and your own password', async ({ page, browser }) => {
    const { ctx, page: phone } = await newPhonePage(browser);
    const name = await signUpAndSkipTutorial(phone);
    await ctx.close();

    await openAdminAsOwner(page);
    const row = page.locator('.admin-user', { hasText: name });
    await row.click();
    await expect(sheet(page, name)).toContainText('Joined');
    await sheet(page, name).getByRole('button', { name: 'Remove account' }).click();
    const s = sheet(page, 'Remove an account');
    await s.getByLabel(`Type "${name}" to confirm`).fill('not-the-name');
    await s.getByLabel('Your password').fill(OWNER_PASSWORD);
    await s.getByRole('button', { name: 'Remove account' }).click();
    await expect(s.getByText('Type the username exactly to confirm.')).toBeVisible();
    await s.getByLabel(`Type "${name}" to confirm`).fill(name);
    await s.getByRole('button', { name: 'Remove account' }).click();
    await expect(page.getByText(`"${name}" was removed.`)).toBeVisible();
    await expect(page.locator('.admin-user', { hasText: name })).toHaveCount(0);
    await expect(page.locator('.audit-row').first()).toContainText(`owner removed the account "${name}"`);
    await expect(page.getByRole('heading', { name: 'Sign-ups' })).toBeVisible();
  });

  test('sign-ups: the switch saves at once', async ({ page }) => {
    await openAdminAsOwner(page);
    const open = page.getByRole('switch', { name: /New people can sign up/ });
    await expect(open).toBeChecked();
    try {
      await open.click();
      await expect(open).not.toBeChecked();
      await expect(page.locator('.audit-row').first()).toContainText('sign-ups closed');
      expect((await (await page.request.get('/api/admin/settings')).json()).allowSignup).toBe(false);
    } finally {
      // The other tests make accounts
      await page.request.put('/api/admin/settings', { data: { allowSignup: true }, headers: { 'X-Requested-With': 'budget-me' } });
    }
    await page.reload();
    await expect(open).toBeChecked();
  });

  test('a normal account sees no admin page', async ({ page }) => {
    await signUpAndSkipTutorial(page);
    await tab(page, 'Home').click();
    await tab(page, 'Settings').click();
    await settingsArea(page, 'Help and about');
    await expect(page.getByRole('button', { name: 'Open the admin page' })).toHaveCount(0);
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/$/); // 2.3.0: it doesn't exist for them, so Home
    expect((await page.request.get('/api/admin/users')).status()).toBe(404);
  });
});
