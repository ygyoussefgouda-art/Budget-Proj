import { expect, test, type Page } from '@playwright/test';
import { isFirstOfMonth, confirmDialog, setUpBudget, sheet, signUpAndSkipTutorial, tab } from './helpers';

/**
 * 4.0.0 (owner: "Accounts + Year review").
 * Accounts: required since 5.7.1 (v571.spec.ts); each starts from today's balance, entries that name it move it, transfers and "Fix balance".
 * Year in review: tap-through cards from Reports any time; in January it opens by itself once on Home.
 * The balance maths and the year numbers are covered by server tests; these check the screens.
 */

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

async function addAccount(page: Page, name: string, kind: 'Bank' | 'Cash' | 'Wallet' | 'Other', balance: string) {
  const s = sheet(page, 'New account');
  await expect(s).toBeVisible();
  await s.getByLabel('Name').fill(name);
  await s.getByRole('group', { name: 'Kind' }).getByRole('button', { name: kind }).click();
  await s.getByLabel('How much is in it today?').fill(balance);
  await s.getByRole('button', { name: 'Add account' }).click();
  await expect(s).toHaveCount(0);
}

test.describe('4.0.0: accounts', () => {
  test('add accounts, pay from one, move money, fix a balance; Home shows the total', async ({ page }) => {
    test.skip(isFirstOfMonth(), 'the income also lands today (isFirstOfMonth)');
    test.setTimeout(120_000);
    await signUpAndSkipTutorial(page);
    await setUpBudget(page);

    // 5.7.1: signing up made the first account (Cash), so the forms ask where the money comes from
    await tab(page, 'Expenses').click();
    await page.getByRole('button', { name: 'Add an expense' }).click();
    let add = sheet(page, 'Add expense');
    await expect(add.getByLabel('Amount')).toBeVisible();
    await expect(add.getByRole('group', { name: 'Paid from' })).toBeVisible();
    await add.getByRole('button', { name: 'Close' }).click();
    await tab(page, 'Home').click();
    await expect(page.locator('.accounts-line')).toBeVisible();

    // More → Accounts: two more accounts
    await tab(page, 'More').click();
    await page.locator('.more-list').getByRole('link', { name: /^Accounts/ }).click();
    await expect(page.getByRole('heading', { name: 'Accounts', level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Add an account' }).click();
    await addAccount(page, 'Banque', 'Bank', '10000');
    await page.getByRole('button', { name: 'Add an account' }).click();
    await addAccount(page, 'Pocket', 'Cash', '500');
    const hero = page.locator('.hero-value');
    await expect(hero).toContainText('10,500');
    await expect(page.getByText('In 3 accounts')).toBeVisible();

    // An expense paid from the bank lowers its balance
    await tab(page, 'Expenses').click();
    await page.getByRole('button', { name: 'Add an expense' }).click();
    add = sheet(page, 'Add expense');
    const paidFrom = add.getByRole('group', { name: 'Paid from' });
    await expect(paidFrom).toBeVisible();
    await paidFrom.getByRole('button', { name: 'Banque' }).click();
    await expect(paidFrom.getByRole('button', { name: 'Banque' })).toHaveAttribute('aria-pressed', 'true');
    await add.getByLabel('Category').selectOption({ label: 'Food' });
    await add.getByLabel('Amount').fill('250');
    await add.getByLabel(/What for/).fill('Groceries');
    await add.getByRole('button', { name: 'Add expense' }).click();
    await expect(add).toHaveCount(0);
    // More than one account: the row says which one
    await expect(page.locator('.list-item', { hasText: 'Groceries' })).toContainText('Banque');

    // Home: all the money is the big number, and the accounts are listed
    await tab(page, 'Home').click();
    const line = page.locator('.accounts-line');
    await expect(line).toContainText('Your accounts');
    await expect(page.locator('.tide .hero-value')).toContainText('10,250');

    // The bank's page: the expense in its history, then a transfer to cash
    await line.click();
    await expect(page.locator('.tank', { hasText: 'Banque' })).toContainText('95% of your money');
    await page.locator('.tank', { hasText: 'Banque' }).click();
    await expect(page.getByRole('heading', { name: 'Banque', level: 1 })).toBeVisible();
    await expect(page.locator('.hero-value')).toContainText('9,750');
    await expect(page.locator('.list-item', { hasText: 'Groceries' })).toContainText('250');

    await page.getByRole('button', { name: 'Transfer' }).click();
    const tr = sheet(page, 'Transfer');
    await tr.getByRole('group', { name: 'To' }).getByRole('button', { name: /Pocket/ }).click();
    await tr.getByLabel('Amount').fill('1000');
    await tr.getByRole('button', { name: 'Move money' }).click();
    await expect(tr).toHaveCount(0);
    await expect(page.locator('.hero-value')).toContainText('8,750');
    await expect(page.locator('.list-item', { hasText: 'To Pocket' })).toBeVisible();

    // Fix balance: the bank really shows 8,700
    await page.getByRole('button', { name: 'Fix balance' }).click();
    const fix = sheet(page, 'Fix balance');
    await fix.getByLabel('What does it really have now?').fill('8700');
    await expect(fix.getByText(/Masrofy is off by 50/)).toBeVisible();
    await fix.getByRole('button', { name: 'Fix it' }).click();
    await expect(fix).toHaveCount(0);
    await expect(page.locator('.hero-value')).toContainText('8,700');

    // Used, so it can't be deleted: offered to archive instead; archived ones leave the total
    await page.getByRole('button', { name: 'Delete account' }).click();
    await page.getByRole('alertdialog', { name: 'Delete account?' }).getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('alertdialog', { name: 'Archive instead?' })).toBeVisible();
    await confirmDialog(page, 'Archive');
    await expect(page.getByRole('heading', { name: 'Accounts', level: 1 })).toBeVisible();
    await expect(page.locator('.hero-value')).toContainText('1,500'); // Pocket: 500 + 1,000
    await expect(page.getByText('In 2 accounts')).toBeVisible();
  });
});

test.describe('4.0.0: year in review', () => {
  /** Two months of last calendar year's data (March and April) for the signed-in user. */
  async function seedYear(page: Page, y: number) {
    const cat = await call(page, 'POST', '/categories', { name: 'Rent', month: `${y}-03` });
    expect(cat.status).toBe(201);
    for (const m of ['03', '04']) {
      expect((await call(page, 'PUT', `/budget/${y}-${m}`, { income: 1000000, uniDays: 0, uniWeeks: 4, uniCost: 0, savePlan: 0, loanPlan: 0 })).status).toBe(200);
      expect((await call(page, 'POST', '/expenses?force=1', { date: `${y}-${m}-05`, categoryId: cat.json.id, amount: m === '03' ? 400000 : 150000, description: `Rent ${m}` })).status).toBeLessThan(300);
    }
  }

  test('opens from Reports: tap through, go back, close', async ({ page }) => {
    await signUpAndSkipTutorial(page);
    const y = new Date().getFullYear() - 1;
    await seedYear(page, y);

    // In January Home has just read last year for the recap; a minute later the app asks the server again.
    await page.clock.install({ time: Date.now() + 60_000 });
    await page.goto('/reports');
    await page.getByRole('button', { name: 'Previous year' }).click();
    await page.getByRole('button', { name: `Your ${y} in review` }).click();
    const yr = page.getByRole('dialog', { name: `Your ${y} in review` });
    await expect(yr).toBeVisible();
    await expect(yr.locator('.yr-year')).toHaveText(String(y));
    await expect(yr).toContainText('2 expenses');

    await yr.getByRole('button', { name: 'Next' }).click();
    await expect(yr).toContainText('You spent');
    await expect(yr.locator('.yr-figure')).toContainText('5,500');
    await yr.getByRole('button', { name: 'Back' }).click();
    await expect(yr.locator('.yr-year')).toHaveText(String(y));

    // Tapping the far side of the card goes on as well
    const stage = yr.locator('.yr-stage');
    const box = (await stage.boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.85, box.y + box.height / 2);
    await expect(yr).toContainText('You spent');
    await yr.getByRole('button', { name: 'Next' }).click();
    await expect(yr).toContainText('Where it went');
    await yr.getByRole('button', { name: 'Next' }).click();
    await expect(yr).toContainText('Best month');
    await expect(yr).toContainText('Toughest month');

    await page.keyboard.press('Escape');
    await expect(yr).toHaveCount(0);
  });

  test('in January it opens by itself once on Home, for the year that ended', async ({ page }) => {
    test.setTimeout(90_000);
    await signUpAndSkipTutorial(page);
    const y = new Date().getFullYear();
    await seedYear(page, y);

    // 10 January next year (the server keeps its own date; the year asked for is this one)
    await page.clock.install({ time: new Date(y + 1, 0, 10, 10, 0, 0).getTime() });
    await page.goto('/');
    // December's wrap-up decides first (nothing to show for this new account); then it opens on Home, at the latest
    // on the next visit there
    const yr = page.getByRole('dialog', { name: `Your ${y} in review` });
    if (!(await yr.waitFor({ timeout: 5000 }).then(() => true, () => false))) {
      await tab(page, 'Expenses').click();
      await tab(page, 'Home').click();
    }
    await expect(yr).toBeVisible();
    await expect(yr.locator('.yr-year')).toHaveText(String(y));
    await yr.getByRole('button', { name: 'Close' }).click();
    await expect(yr).toHaveCount(0);

    // Once only
    await page.reload();
    await tab(page, 'Expenses').click();
    await tab(page, 'Home').click();
    await expect(page.locator('.tide, .first-step').first()).toBeVisible();
    await expect(page.getByRole('dialog', { name: /in review/ })).toHaveCount(0);
  });
});
