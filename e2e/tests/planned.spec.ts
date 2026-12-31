import { expect, test, type Page } from '@playwright/test';
import { setUpBudget, sheet, signUpAndSkipTutorial, tab } from './helpers';

/**
 * 3.11.0: planned expenses (owner: "add a transaction in the future and the app asks them on that day how they spent").
 * A future day in Add expense saves a plan; on that day Home asks: Add (the real amount) or Didn't happen. The phone
 * calendar and the morning note are Android-only (not here); the server rules are covered by server tests.
 */

/** The browser's own tomorrow, 'YYYY-MM-DD', and 10:00 on it (ms). */
const tomorrowInPage = (page: Page) =>
  page.evaluate(() => {
    const d = new Date();
    const t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 10, 0, 0);
    const iso = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    return { iso, at: t.getTime() };
  });

async function planOne(page: Page, date: string, amount: string, what: string) {
  await tab(page, 'Expenses').click();
  await page.getByRole('button', { name: 'Add an expense' }).click();
  const add = sheet(page, 'Add expense');
  // Owner: a Spent / Plan tab at the top
  await add.getByRole('tab', { name: 'Plan' }).click();
  await expect(add.getByLabel('Time')).toHaveCount(0);
  await add.getByLabel('Amount').fill(amount);
  await add.getByLabel('What for? (optional)').fill(what);
  await add.getByLabel('Day').fill(date);
  await expect(add.getByText(', Masrofy asks you how much you really spent.')).toBeVisible();
  await add.getByRole('button', { name: /^Plan for / }).click();
  await expect(add).toHaveCount(0);
}

test.describe('3.11.0: planned expenses', () => {
  test('plan for tomorrow, then on the day add it with the real amount, or say it didn’t happen', async ({ page }) => {
    test.setTimeout(120_000);
    // The phone starts at noon on the server's (UTC) day. Just after midnight in Cairo the phone's "tomorrow" would be two
    // days past the server's date, and the server ignores a phone date more than a day off, so the plan would never come due.
    const serverDay = new Date().toISOString().slice(0, 10);
    await page.clock.install({ time: await page.evaluate((d) => new Date(`${d}T12:00:00`).getTime(), serverDay) });
    await signUpAndSkipTutorial(page);
    await setUpBudget(page);
    const { iso, at } = await tomorrowInPage(page);

    await planOne(page, iso, '500', 'Dentist');
    // Not spent yet: nothing in this month's list, and nothing to answer today
    await expect(page.getByText('No expenses yet.', { exact: false })).toBeVisible();
    await expect(page.locator('.due-card', { hasText: 'Planned' })).toHaveCount(0);
    // A later day picked under Spent moves to Plan by itself
    await page.getByRole('button', { name: 'Add an expense' }).click();
    const spent = sheet(page, 'Add expense');
    await spent.getByLabel('Date').fill(iso);
    await expect(spent.getByRole('tab', { name: 'Plan' })).toHaveAttribute('aria-selected', 'true');
    await expect(spent.getByLabel('Day')).toHaveValue(iso);
    await spent.getByRole('button', { name: 'Close' }).click();

    await planOne(page, iso, '120', 'Cinema');

    // Owner: upcoming plans live under More → Planned
    await tab(page, 'More').click();
    const link = page.locator('.more-list').getByRole('link', { name: /^Planned/ });
    await expect(link).toContainText('2 expenses planned');
    await link.click();
    const coming = page.locator('.planned-list');
    await expect(coming.getByText('Dentist')).toBeVisible();
    await expect(coming.getByText('Cinema')).toBeVisible();
    // 6.1.0: a plan can be made here too, and the form opens on Plan
    await page.getByRole('button', { name: 'Plan an expense' }).click();
    const here = sheet(page, 'Add expense');
    await expect(here.getByRole('tab', { name: 'Plan' })).toHaveAttribute('aria-selected', 'true');
    await here.getByRole('button', { name: 'Close' }).click();
    await expect(here).toHaveCount(0);

    // The next day
    await page.clock.setSystemTime(at);
    await page.reload();
    await tab(page, 'Home').click();
    // When tomorrow is the 1st, the look back at last month opens over Home first.
    if (iso.endsWith('-01')) await page.getByRole('button', { name: /^On to / }).click();
    const card = page.locator('.due-card', { hasText: 'Planned' });
    await expect(card).toContainText('2 to answer');
    await expect(card).toContainText('planned 500 EGP');

    await card.getByRole('button', { name: /^Add Dentist on / }).click();
    const howMuch = card.getByLabel('How much did you spend?');
    await expect(howMuch).toHaveValue('500');
    await howMuch.fill('430');
    await card.getByRole('button', { name: 'Add expense' }).click();
    await expect(card).toContainText('1 to answer');

    await card.getByRole('button', { name: "Cinema didn't happen" }).click();
    await expect(card).toHaveCount(0);

    await tab(page, 'Expenses').click();
    await expect(page.locator('.txn-amount', { hasText: '430' })).toHaveCount(1);
    await expect(page.getByText('Cinema')).toHaveCount(0);
    await page.goto('/planned');
    await expect(page.getByText('Nothing planned.', { exact: false })).toBeVisible();
  });
});
