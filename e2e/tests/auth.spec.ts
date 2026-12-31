import { expect, test } from '@playwright/test';
import { newPhonePage, newUsername, PASSWORD, signIn, signUp, signUpAndSkipTutorial, tab, settingsArea } from './helpers';

test.describe('accounts', () => {
  test('sign-up validates input before sending anything', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Create an account' }).click();
    const create = () => page.getByRole('button', { name: 'Create account', exact: true }).click();
    await page.getByLabel('Username').fill(newUsername());
    await page.getByLabel(/^Password/).fill(PASSWORD);
    await create();
    await expect(page.getByText('Enter your email address.')).toBeVisible();

    await page.getByLabel('Email').fill('not-an-email');
    await create();
    await expect(page.getByText('That email address does not look right.')).toBeVisible();

    await page.getByLabel('Email').fill('someone@example.com');
    await page.getByLabel('Username').fill('x');
    await create();
    await expect(page.getByText(/Usernames are 3–30 characters/)).toBeVisible();

    // The password rules tick off as they are met.
    await page.getByLabel('Username').fill(newUsername());
    const rules = page.getByRole('list', { name: 'Rules for the new password' });
    await page.getByLabel(/^Password/).fill('short');
    await expect(rules.locator('li.ok')).toHaveCount(1);
    await expect(rules.locator('li.ok')).toContainText('One lowercase character');
    await create();
    await expect(page.getByText('Your password does not meet all the rules yet.')).toBeVisible();
    await page.getByLabel(/^Password/).fill('Short-pass-1');
    await expect(rules.locator('li.ok')).toHaveCount(5);
    // 2.1.4: the password is typed twice; a mismatch is shown at once and refused
    await page.getByLabel('Repeat password').fill('Short-pass-2');
    await expect(page.locator('#pw-repeat-hint')).toHaveText('The two passwords do not match.');
    await create();
    await expect(page.locator('.form-error')).toHaveText('The two passwords do not match.');
    await page.getByLabel('Repeat password').fill('Short-pass-1');
    await expect(page.locator('#pw-repeat-hint')).toHaveText('Passwords match.');
    // Show / Hide
    await page.getByRole('button', { name: 'Show' }).first().click();
    await expect(page.getByLabel(/^Password/)).toHaveAttribute('type', 'text');
  });

  test('a new account starts empty, signs out and back in', async ({ page }) => {
    const user = await signUpAndSkipTutorial(page);
    await tab(page, 'Home').click();
    // 2.1.0: Home no longer shows an empty "Where it went" (the ring moved to Reports)
    await expect(page.getByText('Where it went')).toHaveCount(0);
    await expect(page.getByText('Nothing logged yet.')).toBeVisible();

    await tab(page, 'Settings').click();
    // 2.6.0: who you are opens Settings
    await expect(page.getByRole('region', { name: 'Account' }).locator('.identity-name')).toHaveText(user);
    await settingsArea(page, 'Account and security');
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();

    // Wrong password: generic message (does not reveal whether the username exists)
    await signIn(page, user, 'wrong-password');
    await expect(page.getByText('Wrong username or password.')).toBeVisible();
    await signIn(page, 'no.such.user', PASSWORD);
    await expect(page.getByText('Wrong username or password.')).toBeVisible();

    await signIn(page, user);
    await expect(tab(page, 'Home')).toBeVisible();
    // The tutorial is shown only once per account
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('loading screen while signing in, then always Home (not the page you signed out from)', async ({ page }) => {
    // The page itself carries the loading screen, so there is no blank screen before the app's code loads.
    const html = await (await page.request.get('/')).text();
    expect(html).toContain('class="boot-bar"');
    expect(html).toContain('class="boot-tile"'); // the tile takes the theme's colours
    expect(html).toContain('See where every pound goes');

    const user = await signUpAndSkipTutorial(page);
    await tab(page, 'Home').click();
    await tab(page, 'Settings').click();
    await expect(page).toHaveURL(/\/settings$/);
    await settingsArea(page, 'Account and security');
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page).toHaveURL(/\/settings\/account$/); // still there, on the sign-in screen

    // Slow the server down a little so the loading screen can be seen.
    await page.route('**/api/auth/login', async (r) => {
      await new Promise((ok) => setTimeout(ok, 800));
      await r.continue();
    });
    await page.getByLabel('Username').fill(user);
    await page.getByLabel(/^Password/).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    const loading = page.getByRole('status');
    await expect(loading).toContainText('Signing in…');
    await expect(loading.locator('.boot-bar')).toBeVisible();

    await expect(page).toHaveURL(/\/$/);
    await expect(tab(page, 'Home')).toHaveClass(/active/);
    // The fade-out layer goes away and never blocks taps.
    await expect(page.locator('.boot-exit')).toHaveCount(0);
    await expect(page.locator('.splash.boot')).toHaveCount(0);
  });

  test('the same username cannot be taken twice (any capitals)', async ({ page, browser }) => {
    const user = await signUpAndSkipTutorial(page);
    const { ctx, page: other } = await newPhonePage(browser);
    await other.goto('/');
    await other.getByRole('button', { name: 'Create an account' }).click();
    await other.getByLabel('Email').fill('another.person@example.com');
    await other.getByLabel('Username').fill(user.toUpperCase());
    await other.getByLabel(/^Password/).fill(PASSWORD);
    await other.getByLabel('Repeat password').fill(PASSWORD);
    await other.getByRole('button', { name: 'Create account', exact: true }).click();
    await expect(other.getByText(/already taken/)).toBeVisible();
    await ctx.close();
  });

  test('accounts never see each other’s data', async ({ page, browser }) => {
    await signUpAndSkipTutorial(page);
    await page.getByRole('button', { name: 'Add a spending category' }).click();
    await page.getByRole('dialog', { name: 'New category' }).getByLabel('Name').fill('Secret category A');
    await page.getByRole('dialog', { name: 'New category' }).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Secret category A').first()).toBeVisible();

    const { ctx, page: b } = await newPhonePage(browser);
    await signUpAndSkipTutorial(b);
    await expect(b.getByText('No categories yet. Add your first one.')).toBeVisible();
    await expect(b.getByText('Secret category A')).toHaveCount(0);

    // Direct API probing with B's session: A's ids are not reachable
    const state = await b.request.get('/api/state?month=2026-11');
    expect(JSON.stringify(await state.json())).not.toContain('Secret category A');
    await ctx.close();
  });

  test('pages need a session: API returns 401 when signed out', async ({ request }) => {
    for (const path of ['/api/state?month=2026-11', '/api/expenses', '/api/backup', '/api/reports/year?y=2026']) {
      const r = await request.get(path);
      expect(r.status(), path).toBe(401);
    }
  });

  test('first-run setup (5.0.1): payday, income, lock, then the first expense', async ({ page }) => {
    await signUp(page);
    const dlg = page.getByRole('dialog');
    await expect(dlg.getByText('Step 1 of 4')).toBeVisible();
    await expect(dlg.getByRole('button', { name: 'Back' })).toHaveCount(0); // nothing to go back to
    // No income yet: the daily-amount preview asks for it
    await expect(dlg.getByText('Add your income to see it.')).toBeVisible();

    // Step 1: the day the money arrives, saved at once
    await expect(dlg.getByText('When do you get your money?')).toBeVisible();
    await dlg.getByRole('radio', { name: '25' }).click();
    await expect(dlg.getByRole('radio', { name: '25' })).toHaveAttribute('aria-checked', 'true');
    await expect(dlg.getByText('Day saved')).toBeVisible();
    await expect(dlg.getByRole('radio', { name: '30' })).toBeDisabled();
    await expect(dlg.getByText('Paid on the 29th–31st? Choose the 28th.')).toBeVisible();
    // Arrow keys move between days; they don't change the step
    await dlg.getByRole('radio', { name: '25' }).press('ArrowRight');
    await expect(dlg.getByRole('radio', { name: '26' })).toBeFocused();
    await expect(dlg.getByText('Step 1 of 4')).toBeVisible();
    await dlg.getByRole('button', { name: 'Next' }).click();

    // Step 2: the monthly income, saved when going on; the preview works out the daily amount as it is typed
    await expect(dlg.getByText('How much do you get a month?')).toBeVisible();
    await dlg.getByLabel(/Income for/).fill('4500');
    await expect(dlg.getByText(/4,500\sEGP left, until/)).toBeVisible();
    await dlg.getByRole('button', { name: 'Next' }).click();

    // Step 3 (2.1.3): app lock. A mismatch is refused, then the PIN turns the lock on.
    await expect(dlg.getByText('Lock the app with a PIN')).toBeVisible();
    await dlg.getByLabel('PIN (4–6 digits)').fill('2468');
    await dlg.getByLabel('Repeat the PIN').fill('2469');
    await dlg.getByRole('button', { name: 'Next' }).click();
    await expect(dlg.getByText('The two PINs do not match.')).toBeVisible();
    await dlg.getByLabel('Repeat the PIN').fill('2468');
    await dlg.getByRole('button', { name: 'Turn on app lock' }).click();
    await expect(dlg.getByText('App lock is on.')).toBeVisible();
    await dlg.getByRole('button', { name: 'Next' }).click();

    // Step 4: log the first expense (the bottom bar shows under the setup); it ends on Home with quick add open
    await expect(dlg.getByText('Step 4 of 4')).toBeVisible();
    await expect(dlg.getByText('Log what you spend')).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
    await dlg.getByRole('button', { name: 'Log an expense' }).click();
    await expect(page.getByRole('dialog', { name: 'Add expense' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByText('Your budget left').locator('..')).toContainText('4,500 EGP');

    // The PIN set in the tour really locks the app (switch Settings to "lock right away", then reopen)
    await tab(page, 'Settings').click();
    await settingsArea(page, 'Account and security');
    await page.getByLabel('Lock the app').selectOption({ label: 'Right away' });
    await page.reload();
    const lock = page.getByRole('dialog', { name: 'App locked' });
    await expect(lock).toBeVisible();
    for (const d of '2468') await lock.getByRole('button', { name: d, exact: true }).click();
    await expect(lock).toHaveCount(0);
    await expect(page.getByText('Step 1 of 4')).toHaveCount(0); // finished: not shown again
  });

  test('tour: arrow keys save, focus comes back, a replay reads the lock again', async ({ page }) => {
    await signUp(page);
    const dlg = page.getByRole('dialog');
    const next = dlg.getByRole('button', { name: 'Next' });
    await next.click();

    // The arrow key leaves the income and lock steps like Next does: what was typed is saved
    await dlg.getByLabel(/Income for/).fill('3000');
    await next.focus();
    await page.keyboard.press('ArrowRight');
    await expect(dlg.getByText('Lock the app with a PIN')).toBeVisible();
    await dlg.getByLabel('PIN (4–6 digits)').fill('1357');
    await dlg.getByLabel('Repeat the PIN').fill('1357');
    await next.focus();
    await page.keyboard.press('ArrowRight');
    await expect(dlg.getByText('Log what you spend')).toBeVisible();

    // Skip: focus goes back to the page, not to <body>
    await dlg.getByRole('button', { name: 'Skip' }).click();
    await expect(dlg).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.activeElement !== document.body)).toBe(true);
    await expect(page.getByText('Your budget left').locator('..')).toContainText(/3,000\sEGP/);

    // The lock is on; turn it off in Settings, then replay the tour: the lock step asks for a PIN again
    await tab(page, 'Settings').click();
    await settingsArea(page, 'Account and security');
    await page.getByRole('switch', { name: /^App lock/ }).click();
    const off = page.getByRole('dialog', { name: 'Turn off app lock' });
    await off.getByLabel('Current PIN').fill('1357');
    await off.getByRole('button', { name: 'Turn off' }).click();
    await expect(off).toHaveCount(0);
    await page.goto('/settings'); // 3.6.0: the tutorial lives under Help and about
    await settingsArea(page, 'Help and about');
    await page.getByRole('button', { name: 'Show the tutorial again' }).click();
    for (let n = 0; n < 2; n++) await next.click();
    await expect(dlg.getByText('Lock the app with a PIN')).toBeVisible();
    await expect(dlg.getByText('App lock is on.')).toHaveCount(0);
    await expect(dlg.getByLabel('PIN (4–6 digits)')).toHaveValue('');
  });

  test('the setup fits a small phone: Skip and the buttons stay on screen', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 600 });
    await signUp(page);
    const dlg = page.getByRole('dialog');
    // The payday step (the first) is the tallest
    for (const name of ['Skip', 'Next']) {
      const box = (await dlg.getByRole('button', { name }).boundingBox())!;
      expect(box.y, name).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height, name).toBeLessThanOrEqual(600);
    }
  });

  test('change password, then the old one stops working; delete account', async ({ page }) => {
    const user = await signUpAndSkipTutorial(page);
    await tab(page, 'Home').click();
    await tab(page, 'Settings').click();
    await settingsArea(page, 'Account and security');

    await page.getByRole('button', { name: 'Change password' }).click();
    const s = page.getByRole('dialog', { name: 'Change password' });
    await s.getByLabel('Current password').fill('wrong-password-1');
    await s.getByLabel(/^New password/).fill('Brand-new-pass-1');
    await s.getByLabel('Repeat new password').fill('Brand-new-pass-1');
    await s.getByRole('button', { name: 'Change password' }).click();
    await expect(s.getByText('Your current password is not right.')).toBeVisible();
    await s.getByLabel('Current password').fill(PASSWORD);
    await s.getByRole('button', { name: 'Change password' }).click();
    await expect(s).toHaveCount(0, { timeout: 30_000 }); // two password hashes: slow on purpose, over 10 s on a busy computer
    await expect(page.getByText('Password changed. Other devices were signed out.')).toBeVisible();

    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await signIn(page, user, PASSWORD);
    await expect(page.getByText('Wrong username or password.')).toBeVisible();
    await signIn(page, user, 'Brand-new-pass-1');
    await expect(tab(page, 'Home')).toBeVisible();

    // Delete the account: password + confirmation, then it is gone
    await tab(page, 'Home').click();
    await tab(page, 'Settings').click();
    await settingsArea(page, 'Account and security');
    await page.getByRole('button', { name: 'Delete my account' }).click();
    const d = page.getByRole('dialog', { name: 'Delete my account' });
    await d.getByLabel('Your password').fill('Brand-new-pass-1');
    await d.getByRole('button', { name: 'Delete my account' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
    await signIn(page, user, 'Brand-new-pass-1');
    await expect(page.getByText('Wrong username or password.')).toBeVisible();
  });
});
