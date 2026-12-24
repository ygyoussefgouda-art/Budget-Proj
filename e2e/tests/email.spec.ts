import { expect, test } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { emailFor, PASSWORD, signUpAndSkipTutorial, tab, settingsArea } from './helpers';

const outbox = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'mail-outbox');

/** The newest reset code emailed to this address (the test server writes mails to e2e/mail-outbox). */
async function codeFromEmail(to: string): Promise<string> {
  for (let i = 0; i < 50; i++) {
    let files: string[] = [];
    try {
      files = readdirSync(outbox).sort();
    } catch {
      // folder not made yet
    }
    for (const f of files.reverse()) {
      const m = JSON.parse(readFileSync(path.join(outbox, f), 'utf8')) as { to: string; text: string };
      if (m.to === to) return /([A-Z2-9]{5}-[A-Z2-9]{5})/.exec(m.text)![1];
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`no email to ${to}`);
}

test.describe('0.6.3: email', () => {
  test('forgot password by username: the code goes to the registered email; new password; sign in with the email', async ({ page }) => {
    const name = await signUpAndSkipTutorial(page);
    const email = emailFor(name);
    await tab(page, 'Home').click();
    await tab(page, 'Settings').click();
    await expect(page.getByText(email)).toBeVisible(); // shown under Account
    await settingsArea(page, 'Account and security');
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();

    await page.getByRole('button', { name: 'Forgot password?' }).click();
    await page.getByLabel('Username or email').fill(name.toUpperCase()); // the username, not the email
    await page.getByRole('button', { name: 'Email me a code' }).click();
    await expect(page.getByText('We emailed you a code')).toBeVisible();
    await expect(page.getByText("Can't see it? Look in your spam folder.")).toBeVisible();
    const code = await codeFromEmail(email); // arrives at the account's email

    await page.getByLabel('Reset code').fill(code);
    await page.getByLabel(/^New password/).fill('weakpassword');
    await page.getByRole('button', { name: 'Set new password' }).click();
    await expect(page.getByText('Your password does not meet all the rules yet.')).toBeVisible();
    await page.getByLabel(/^New password/).fill('Fresh-start-77');
    await page.getByLabel('Repeat password').fill('Fresh-start-77');
    await page.getByRole('button', { name: 'Set new password' }).click();
    await expect(page.getByText('Password changed. Sign in with your new password.')).toBeVisible();

    // Sign in with the email instead of the username
    await page.getByLabel('Username or email').fill(email);
    await page.getByLabel(/^Password/).fill('Fresh-start-77');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  });

  test('6.1.1: an unknown username or address is told so, and stays on the first step', async ({ page }) => {
    await page.goto('/');
    for (const who of ['nobody.at.all@example.com', 'no.such.person']) {
      await page.getByRole('button', { name: 'Forgot password?' }).click();
      await page.getByLabel('Username or email').fill(who);
      await page.getByRole('button', { name: 'Email me a code' }).click();
      await expect(page.getByText('No account has that username or email. Check the spelling, or create a new account.')).toBeVisible();
      await expect(page.getByLabel('Reset code')).toHaveCount(0);
      await page.getByRole('button', { name: 'Back to sign in' }).click();
    }
  });

  test('change the email in Settings (needs the password)', async ({ page }) => {
    const name = await signUpAndSkipTutorial(page);
    await tab(page, 'Home').click();
    await tab(page, 'Settings').click();
    await page.getByRole('button', { name: 'Change email', exact: true }).click();
    const s = page.getByRole('dialog', { name: 'Change email' });
    await s.getByLabel('Email').fill(`new.${name}@example.com`);
    await s.getByLabel('Your password', { exact: true }).fill(PASSWORD);
    await s.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Email saved.')).toBeVisible();
    await expect(page.getByText(`new.${name}@example.com`)).toBeVisible();
  });
});
