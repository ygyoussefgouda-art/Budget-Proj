import { expect, test } from '@playwright/test';
import { confirmDialog, newPhonePage, sheet, signUpAndSkipTutorial, tab } from './helpers';

// A real 1×1 PNG (the app shrinks photos with a canvas before upload, so it must decode).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

/** 3.0.0 Phase D: friends, a loan request from ask to "Got it", and settling up a group. Two real accounts. */
test.describe('3.0.0: friends and loan requests', () => {
  test('befriend, ask for a loan, approve with a screenshot, confirm it arrived; then settle a group', async ({ page, browser }) => {
    test.setTimeout(180_000);
    const ann = await signUpAndSkipTutorial(page);
    const bob = await newPhonePage(browser);
    const bobName = await signUpAndSkipTutorial(bob.page);

    // Bob asks Ann to be friends; Ann accepts
    await bob.page.goto('/friends');
    await bob.page.getByRole('button', { name: 'Add a friend' }).click();
    await bob.page.getByLabel('Username').fill(ann);
    await bob.page.getByRole('button', { name: 'Send friend request' }).click();
    await expect(bob.page.locator('.face', { hasText: ann })).toContainText('Hasn’t answered yet');
    await page.goto('/friends');
    await expect(page.getByText(`${bobName} wants to be friends`)).toBeVisible();
    await page.getByRole('button', { name: 'Accept' }).click();
    await expect(page.locator('.face', { hasText: bobName })).toContainText('All square');

    // Bob asks Ann for 500
    await bob.page.reload();
    await bob.page.locator('.face', { hasText: ann }).click();
    await bob.page.getByRole('button', { name: 'Ask for a loan' }).click();
    const ask = sheet(bob.page, `Ask ${ann} for a loan`);
    await ask.getByLabel('Amount').fill('500');
    await ask.getByLabel('What for (optional)').fill('Books');
    await ask.getByRole('button', { name: 'Send request' }).click();
    await expect(bob.page.locator('.loan-request')).toContainText(`Waiting for ${ann} to answer`);

    // Ann sees it waiting (More badge), approves, attaches the transfer screenshot and sends it
    await page.goto('/');
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /More, 1 thing waiting for you/ })).toBeVisible();
    await page.goto('/friends');
    const card = page.locator('.loan-request', { hasText: `${bobName} asks to borrow` });
    await expect(card).toContainText('Books');
    // Approving commits money, so it asks first and says what happens next
    await card.getByRole('button', { name: 'Approve 500 EGP' }).click();
    await confirmDialog(page, 'Approve');
    await card.locator('input[type=file]').setInputFiles({ name: 'instapay.png', mimeType: 'image/png', buffer: PNG });
    await expect(page.getByText('Screenshot attached.')).toBeVisible();
    await card.getByRole('button', { name: 'I sent it' }).click();
    await expect(card).toContainText(`Sent. Waiting for ${bobName} to confirm.`);

    // Bob sees the screenshot and confirms; it's a loan on both sides
    await bob.page.reload();
    const mine = bob.page.locator('.loan-request', { hasText: `You asked ${ann}` });
    await expect(mine).toContainText(`${ann} says they sent it.`);
    await mine.getByRole('button', { name: 'See screenshot' }).click();
    await expect(sheet(bob.page, 'Transfer screenshot').locator('img')).toBeVisible();
    await bob.page.keyboard.press('Escape');
    await mine.getByRole('button', { name: 'Got it' }).click();
    await expect(bob.page.getByText(`Great. It’s in Loans as money you owe ${ann}.`)).toBeVisible();
    await tab(bob.page, 'Loans').click();
    await expect(bob.page.locator('.list-item', { hasText: ann }).first()).toContainText('500');
    await expect(bob.page.getByText(`Shared with ${ann}`)).toBeVisible();
    await bob.page.goto('/friends');
    await expect(bob.page.locator('.face', { hasText: ann })).toContainText('You owe 500 EGP');

    // A group with Bob picked from friends; Ann pays 300 for both; Bob settles up
    await page.goto('/groups');
    await page.getByRole('button', { name: 'New group' }).click();
    await sheet(page, 'New group').getByLabel('Group name').fill('Books club');
    await sheet(page, 'New group').getByRole('button', { name: 'Make group' }).click();
    await page.getByRole('button', { name: 'Invite people' }).first().click();
    const inv = sheet(page, 'Invite people');
    await inv.locator('.invite-row', { hasText: bobName }).getByRole('button', { name: 'Invite' }).click();
    await expect(inv.getByText('Invited, not joined yet')).toBeVisible();
    await page.keyboard.press('Escape');
    await bob.page.goto('/groups');
    await bob.page.locator('.group-invitation').getByRole('button', { name: 'Join' }).click();
    await expect(bob.page.getByRole('heading', { name: 'Books club' })).toBeVisible();

    await page.reload();
    await page.getByRole('button', { name: 'Add shared expense' }).click();
    const add = sheet(page, 'Add shared expense');
    await add.getByLabel('Amount').fill('300');
    await add.getByRole('button', { name: 'Add shared expense' }).click();
    // Owner's decision: ask each time whether my share goes into my budget
    const share = sheet(page, 'Your share');
    await expect(share).toContainText('Add your 150 EGP share to your budget?');
    await share.getByRole('button', { name: 'Not now' }).click();

    await bob.page.reload();
    await bob.page.getByRole('button', { name: 'Settle up' }).click();
    const settle = sheet(bob.page, 'Settle up');
    await expect(settle.locator('.settle-row')).toContainText('150 EGP');
    await settle.getByRole('button', { name: 'Mark as paid' }).click();
    await settle.getByRole('button', { name: 'Mark as paid' }).click();
    // Two-step (owner's choice): it counts once Ann confirms it arrived
    await expect(bob.page.getByText(/Marked as paid\. .*will be asked to confirm it arrived\./)).toBeVisible();
    await expect(bob.page.locator('.group-hero')).toContainText('You owe 150 EGP');
    await page.reload();
    const waiting = page.locator('.loan-request', { hasText: 'says they paid you' });
    await expect(waiting).toContainText('150 EGP');
    await waiting.getByRole('button', { name: 'Got it' }).click();
    await expect(page.getByText('All settled in Books club.')).toBeVisible();
    await expect(page.locator('.group-hero')).toContainText('All square');
    await bob.page.reload();
    await expect(bob.page.locator('.group-hero')).toContainText('All square');
    await bob.ctx.close();
  });
});
