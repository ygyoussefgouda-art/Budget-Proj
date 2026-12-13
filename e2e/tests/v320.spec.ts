import { expect, test } from '@playwright/test';
import { sheet, signUpAndSkipTutorial } from './helpers';

/**
 * 3.2.0: repeating shared bills (owner's choices: ask first, monthly or weekly). A bill set up for today's day is
 * due at once: "Add" opens the shared-expense form filled in (the amount can change), and the usual "add your
 * share to your budget?" follows. Who may skip/change and "once per date" are covered by server tests.
 */
test.describe('3.2.0: repeating shared bills', () => {
  test('set up rent, add this month with a different amount, then make it weekly and pause it', async ({ page }) => {
    test.setTimeout(120_000);
    await signUpAndSkipTutorial(page);
    await page.goto('/groups');
    await page.getByRole('button', { name: 'New group' }).click();
    const ng = sheet(page, 'New group');
    await ng.getByLabel('Group name').fill('Flat 7');
    await ng.getByRole('button', { name: 'Make group' }).click();
    await expect(page.getByRole('heading', { name: 'Flat 7' })).toBeVisible();

    // Set up: monthly is the default, on today's day of the month
    await expect(page.getByText('set it up once, and Masrofy asks when it’s due')).toBeVisible();
    await page.getByRole('button', { name: 'Set up a repeating bill' }).click();
    const setUp = sheet(page, 'Set up a repeating bill');
    await setUp.getByLabel('Amount').fill('6000');
    await setUp.getByRole('button', { name: 'Set up repeating bill' }).click();
    await expect(setUp.getByText('Give the bill a name, like Rent.')).toBeVisible();
    await setUp.getByLabel('Name').fill('Rent');
    await expect(setUp.getByLabel('On day')).toHaveValue(String(await page.evaluate(() => new Date().getDate())));
    await setUp.getByRole('button', { name: 'Set up repeating bill' }).click();
    await expect(setUp).toHaveCount(0);

    // Due today: nothing was added by itself; Add opens the form filled in
    const due = page.locator('.bill-due', { hasText: 'Rent is due' });
    await expect(due).toContainText('6,000 EGP');
    await expect(page.getByText('Nothing shared yet')).toBeVisible();
    await due.getByRole('button', { name: 'Add', exact: true }).click();
    const add = sheet(page, 'Rent');
    await expect(add.getByLabel('Amount')).toHaveValue('6,000');
    await expect(add.getByLabel('What for')).toHaveValue('Rent');
    await add.getByLabel('Amount').fill('6500');
    await add.getByRole('button', { name: 'Add shared expense' }).click();
    // The usual question about my own budget follows
    await expect(sheet(page, 'Your share')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(due).toHaveCount(0);
    await expect(page.locator('.list-item', { hasText: 'Rent' }).filter({ hasText: 'paid 6,500 EGP' })).toBeVisible();
    await expect(page.locator('.list-item', { hasText: 'Every month on day' })).toContainText('You pay');
    await expect(page.locator('.list-item', { hasText: 'Every month on day' })).toContainText('Next:');

    // Change it to weekly on Friday, then pause it
    await page.locator('.list-item', { hasText: 'Every month on day' }).getByRole('button').click();
    const edit = sheet(page, 'Repeating bill');
    await edit.getByRole('tab', { name: 'Every week' }).click();
    await edit.getByRole('combobox', { name: 'On', exact: true }).selectOption({ label: 'Friday' });
    await edit.getByLabel('Paused').check();
    await edit.getByRole('button', { name: 'Save' }).click();
    await expect(edit).toHaveCount(0);
    const row = page.locator('.list-item', { hasText: 'Every week on Friday' });
    await expect(row).toContainText('Paused');

    // The activity log says what happened
    await page.getByRole('button', { name: 'Activity' }).click();
    const log = sheet(page, 'Activity');
    // (names sit in bidi isolates, U+2068 … U+2069)
    await expect(log).toContainText(/You set up ⁨Rent⁩ to repeat \(6,000\sEGP\)/);
    await expect(log).toContainText(/You added ⁨Rent⁩ \(6,500\sEGP\)/);
    // Weekly + paused in one save is a change, not just a pause
    await expect(log).toContainText(/You changed the repeating bill ⁨Rent⁩/);
    await page.keyboard.press('Escape');

    // Resuming on its own says so
    await row.getByRole('button').click();
    const again = sheet(page, 'Repeating bill');
    await again.getByLabel('Paused').uncheck();
    await again.getByRole('button', { name: 'Save' }).click();
    await expect(row).not.toContainText('Paused');
    await page.getByRole('button', { name: 'Activity' }).click();
    await expect(sheet(page, 'Activity')).toContainText(/You resumed ⁨Rent⁩/);
    await page.keyboard.press('Escape');

    // Removing it keeps what was already added
    await row.getByRole('button').click();
    await sheet(page, 'Repeating bill').getByRole('button', { name: 'Remove repeating bill' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
    await expect(page.locator('.list-item', { hasText: 'Every week on Friday' })).toHaveCount(0);
    await expect(page.locator('.list-item', { hasText: 'paid 6,500 EGP' })).toBeVisible();
  });
});
