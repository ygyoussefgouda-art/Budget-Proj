import { expect, test, type Page } from '@playwright/test';
import { sheet, signUpAndSkipTutorial, tab } from './helpers';

/** 6.1.2 "Save on payday": the switch in a goal, then one tap on Home. */
async function goal(page: Page, name: string, monthly: string) {
  await page.getByRole('button', { name: 'Add a goal' }).click();
  const s = sheet(page, 'New savings goal');
  await s.getByLabel('Saving for').fill(name);
  await s.getByLabel('Target amount').fill('10000');
  await expect(s.getByLabel(/Ask me on payday/)).toHaveCount(0); // nothing to ask for yet
  await s.getByLabel(/Planned per month/).fill(monthly);
  await s.getByLabel(/Ask me on payday/).check();
  await s.getByRole('button', { name: 'Save' }).click();
  await expect(s).toHaveCount(0);
}

test('asks on payday; one tap saves it, "Not this month" does not', async ({ page }) => {
  await signUpAndSkipTutorial(page, undefined, { Bank: '5000', Cash: '100' });
  const day = await page.evaluate(() => new Date().getDate());
  test.skip(day > 28, 'payday can be the 1st to the 28th, so it cannot be today');
  // Payday is today
  const r = await page.request.put('/api/settings', { data: { monthStartDay: day }, headers: { 'X-Requested-With': 'budget-me' } });
  expect(r.ok()).toBe(true);
  await page.reload();

  await tab(page, 'Savings').click();
  await goal(page, 'Laptop', '500');
  await goal(page, 'Trip', '300');

  await tab(page, 'Home').click();
  const card = page.locator('.due-card', { hasText: 'Save on payday' });
  await expect(card.getByText('Put 500 EGP into Laptop?')).toBeVisible();
  await expect(card.getByText('Payday is today')).toHaveCount(2);
  await card.getByRole('button', { name: 'Cash' }).click();
  await card.getByRole('button', { name: 'Save 500 EGP for Laptop' }).click();
  await expect(page.getByText('500 EGP saved for Laptop.')).toBeVisible();
  await expect(card.getByText(/Laptop/)).toHaveCount(0);
  await card.getByRole('button', { name: 'Not this month: Trip' }).click();
  await expect(card).toHaveCount(0);

  await tab(page, 'Savings').click();
  await expect(page.getByText('500 EGP of 10,000 EGP')).toBeVisible();
  await expect(page.locator('.due-card')).toHaveCount(0);
  // The phone's date, as the app sends it: just after midnight in Cairo the server's own is still yesterday
  const today = await page.evaluate(() => new Date().toLocaleDateString('en-CA'));
  const state = await (await page.request.get(`/api/state?month=${today.slice(0, 7)}`, { headers: { 'X-Local-Date': today } })).json();
  expect(state.goalEntries).toHaveLength(1);
  expect(state.accounts.find((a: { name: string }) => a.name === 'Cash').balance).toBe(-40_000);
});
