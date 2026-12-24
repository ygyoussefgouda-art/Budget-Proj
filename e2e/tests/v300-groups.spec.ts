import { expect, test } from '@playwright/test';
import { newPhonePage, sheet, signUpAndSkipTutorial } from './helpers';

/** 3.0.0 Phase C: shared budgets with friends, with three real accounts in three separate browsers. */
test.describe('3.0.0: groups', () => {
  test('make a group, invite by code and by username, split a bill, see who owes whom', async ({ page, browser }) => {
    test.setTimeout(150_000);
    await signUpAndSkipTutorial(page);

    // Ann makes "Flat 4B" from More → Groups
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'More' }).click();
    await page.locator('.more-list').getByRole('link', { name: /^Groups/ }).click();
    await expect(page.getByText('Make a group or join one with a code', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'New group' }).click();
    const ng = sheet(page, 'New group');
    await ng.getByLabel('Group name').fill('Flat 4B');
    await ng.getByRole('button', { name: 'Make group' }).click();
    await expect(page).toHaveURL(/\/groups\/\d+$/);
    await expect(page.getByRole('heading', { name: 'Flat 4B' })).toBeVisible();

    // An invite code, shown once
    await page.getByRole('button', { name: 'Invite people' }).first().click();
    const inv = sheet(page, 'Invite people');
    await inv.getByRole('button', { name: 'Make an invite link' }).click();
    const code = (await inv.locator('.invite-code').innerText()).trim();
    expect(code).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);

    // Bob joins with the code
    const bob = await newPhonePage(browser);
    await signUpAndSkipTutorial(bob.page);
    await bob.page.goto('/groups');
    await bob.page.getByRole('button', { name: 'Join with a code' }).click();
    const join = sheet(bob.page, 'Join with a code');
    await join.getByLabel('Invite code').fill(code.toLowerCase());
    await join.getByRole('button', { name: 'Next' }).click();
    await join.getByRole('button', { name: 'Join Flat 4B' }).click();
    await expect(bob.page.getByRole('heading', { name: 'Flat 4B' })).toBeVisible();

    // Cara is invited by her exact username and accepts in the app
    const cara = await newPhonePage(browser);
    const caraName = await signUpAndSkipTutorial(cara.page);
    await inv.getByLabel('Their exact username').fill(caraName.toUpperCase());
    await inv.getByRole('button', { name: 'Invite', exact: true }).click();
    await expect(inv.getByText('Invited, not joined yet')).toBeVisible();
    await cara.page.goto('/groups');
    await expect(cara.page.locator('.group-invitation')).toContainText('invited you to Flat 4B');
    await cara.page.locator('.group-invitation').getByRole('button', { name: 'Join' }).click();
    await expect(cara.page.getByRole('heading', { name: 'Flat 4B' })).toBeVisible();

    // Bob paid 300 for groceries, split equally between the three
    await bob.page.reload();
    await bob.page.getByRole('button', { name: 'Add shared expense' }).click();
    const add = sheet(bob.page, 'Add shared expense');
    await add.getByLabel('Amount').fill('300');
    await add.getByLabel('What for').fill('Groceries');
    await expect(add.locator('.split-share')).toHaveText(['100 EGP', '100 EGP', '100 EGP']);
    await add.getByRole('button', { name: 'Add shared expense' }).click();
    await expect(add).toHaveCount(0);
    await expect(bob.page.locator('.group-hero')).toContainText("You're owed 200 EGP");

    // Everyone sees the same balances (others' changes show when the group is opened)
    await page.keyboard.press('Escape');
    await page.reload();
    await expect(page.locator('.group-hero')).toContainText('You owe 100 EGP');
    await expect(page.locator('.list-item', { hasText: 'Groceries' })).toContainText('Your share');
    await cara.page.goto('/groups');
    await expect(cara.page.locator('.group-card', { hasText: 'Flat 4B' })).toContainText('You owe 100 EGP');

    // Only who added or paid can change it: Ann's view of Bob's expense is a plain row, not a button
    const row = page.locator('.list-item', { hasText: 'Groceries' });
    await expect(row.locator('.list-main.is-static')).toBeVisible();
    await expect(row.getByRole('button', { name: /Groceries/ })).toHaveCount(0);
    await bob.ctx.close();
    await cara.ctx.close();
  });
});
