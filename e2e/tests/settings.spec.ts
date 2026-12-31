import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { setUpBudget, signUpAndSkipTutorial, tab, settingsArea } from './helpers';

test.describe('settings, language and navigation', () => {
  test.beforeEach(async ({ page }) => {
    await signUpAndSkipTutorial(page);
  });

  test('Arabic (Egyptian) switches the whole app to right-to-left and back', async ({ page }) => {
    await tab(page, 'Home').click();
    await tab(page, 'Settings').click();
    await page.getByRole('tab', { name: 'عربي' }).click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.getByRole('heading', { name: 'الإعدادات' })).toBeVisible();

    // Survives a reload (saved on the device) and the tabs are Egyptian Arabic
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    const nav = page.locator('.bottom-nav'); // Settings has a menu of its own
    await expect(nav).toContainText('المصاريف');
    await expect(nav).toContainText('الميزانية');
    await expect(nav).toContainText('المزيد'); // 2.0.0: Savings and Loans are under More

    await page.getByRole('tab', { name: 'English' }).click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  });

  test('3.4.0: a theme (Silver since 6.0.0) changes the app at once, has a light version, and is saved on the account', async ({ page }) => {
    await setUpBudget(page); // Home shows the coloured band once there is an income
    await tab(page, 'Home').click();
    // The water is racing green by default
    await expect(page.locator('.tide-water')).toHaveCSS('background-color', 'rgb(10, 74, 42)');
    await tab(page, 'Settings').click();
    const html = page.locator('html');
    const picker = page.getByRole('group', { name: 'Theme' });
    await expect(picker.getByRole('button')).toHaveCount(4); // 6.0.0: Racing Green, Crimson, Cobalt, Silver
    await expect(picker.getByRole('button', { name: /Aero|Midnight|Velvet|Espresso|Aubergine|Saffron|Denim/ })).toHaveCount(0);
    await picker.getByRole('button', { name: 'Cobalt' }).click(); // 5.0.8: Sea Glass renamed Cobalt
    await expect(html).toHaveAttribute('data-look', 'sea-glass');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0e1116');
    await expect(page.locator('.tab-add')).toHaveCSS('background-color', 'rgb(255, 168, 88)'); // the + is the secondary: flame
    // A signed-out phone that still remembers a removed theme opens in the one that took its place
    for (const [gone, now] of [['midnight-ink', 'silver'], ['espresso', 'silver'], ['denim', 'silver'], ['saffron', null], ['aubergine', null]] as const) {
      const ctx = await page.context().browser()!.newContext();
      await ctx.addInitScript((v) => localStorage.setItem('sb-look', v), gone);
      const phone = await ctx.newPage();
      await phone.goto(new URL('/', page.url()).href);
      await expect(phone.getByRole('button', { name: 'Create an account' })).toBeVisible();
      expect(await phone.locator('html').getAttribute('data-look'), gone).toBe(now);
      await ctx.close();
    }
    await picker.getByRole('button', { name: 'Racing Green' }).click();
    await expect(picker.getByRole('button', { name: 'Racing Green' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Accent colour', { exact: true })).toHaveCount(0); // accents are gone
    await expect(html).not.toHaveAttribute('data-look', /./);

    await picker.getByRole('button', { name: 'Silver' }).click();
    await expect(html).toHaveAttribute('data-look', 'silver');
    await expect(picker.getByRole('button', { name: 'Silver' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.tab-add')).toHaveCSS('background-color', 'rgb(235, 161, 58)'); // Silver's amber +
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0e1011');

    // It lives on the account, not only on this device: forget the device copy and it comes back
    await page.evaluate(() => localStorage.removeItem('sb-look'));
    await page.reload();
    await expect(html).toHaveAttribute('data-look', 'silver');

    // Silver has a light version: slightly deeper water, its own light page
    await page.getByRole('tab', { name: 'Light' }).click();
    await expect(html).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#eef0f2');
    await tab(page, 'Home').click();
    await expect(page.locator('.tide-water')).toHaveCSS('background-color', 'rgb(166, 176, 185)');
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(238, 240, 242)');

    await tab(page, 'Settings').click();
    await page.getByRole('tab', { name: 'Dark', exact: true }).click();
    await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Racing Green' }).click();
    await expect(html).not.toHaveAttribute('data-look', /./);
  });

  test('language selector is on the sign-in screen and defaults to the phone language', async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: `http://localhost:${process.env.E2E_PORT || 3100}`, locale: 'ar-EG' });
    const p = await ctx.newPage();
    await p.goto('/');
    await expect(p.locator('html')).toHaveAttribute('dir', 'rtl'); // System = Arabic phone
    await expect(p.getByRole('button', { name: 'تسجيل الدخول', exact: true })).toBeVisible();
    await p.getByLabel('اللغة').selectOption('en');
    await expect(p.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(p.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
    await ctx.close();
  });

  test('5.0.5: dark / light follows the phone until you pick one', async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: `http://localhost:${process.env.E2E_PORT || 3100}`, colorScheme: 'light' });
    const p = await ctx.newPage();
    await p.goto('/');
    await expect(p.locator('html')).toHaveAttribute('data-theme', 'light'); // System = light phone
    await p.emulateMedia({ colorScheme: 'dark' });
    await expect(p.locator('html')).toHaveAttribute('data-theme', 'dark'); // and it follows a change live
    await ctx.close();
  });

  test('light / dark theme', async ({ page }) => {
    await tab(page, 'Home').click();
    await tab(page, 'Settings').click();
    await page.getByRole('tab', { name: 'Light' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bg).toBe('rgb(246, 242, 232)'); // #f6f2e8 (6.0.0 Racing Green light page)
    await page.getByRole('tab', { name: 'Dark', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(13, 21, 17)'); // #0d1511 (6.0.0 Racing Green dark page)
  });

  test('month start day changes the budget month range', async ({ page }) => {
    await tab(page, 'Home').click();
    await tab(page, 'Settings').click();
    await settingsArea(page, 'Your month');
    // 2.8.1: one row under "Your month" opens the calendar in a sheet
    await page.getByRole('button', { name: /I get my money on day 1st/ }).click();
    const s = page.getByRole('dialog', { name: 'Month start' });
    await s.getByRole('radio', { name: '10' }).click();
    await expect(s.getByRole('radio', { name: '10' })).toHaveAttribute('aria-checked', 'true');
    await expect(s.getByText(/Each month starts on the 10th/)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(s).toBeHidden();
    await expect(page.getByRole('button', { name: /I get my money on day 10th/ })).toBeVisible();
    await tab(page, 'Home').click();
    await expect(page.locator('.month-range')).toHaveText(/^10\s\w{3} – 9\s\w{3}$/);
  });

  test('5.0.2: marking today as a day off makes Home show a day off', async ({ page }) => {
    await setUpBudget(page);
    await tab(page, 'Home').click();
    await expect(page.locator('.tide-perday')).toHaveText(/^You can spend .+ (a day until|today)/);
    await tab(page, 'Settings').click();
    await settingsArea(page, 'Your month');
    // The phone's weekday (the test runner may be in UTC, a day behind Cairo just after midnight).
    const today = await page.evaluate(() => new Date().toLocaleDateString('en-GB', { weekday: 'long' }));
    const day = page.getByRole('group', { name: 'Your days off' }).getByRole('button', { name: today });
    await expect(day).toHaveAttribute('aria-pressed', 'false');
    await day.click();
    await expect(day).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Days saved')).toBeVisible();
    await expect(page.getByText(/spread over the other 6 days a week/)).toBeVisible();
    await tab(page, 'Home').click();
    // On the month's last day there are no other days left to spend on, so Home gives today's amount instead.
    const lastDay = await page.evaluate(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getDate() === 1; });
    await expect(page.locator('.tide-perday')).toHaveText(lastDay ? /^You can spend .+ today$/ : /^Day off\. .+ a day on your other days until/);
  });

  test('every tab opens at the top', async ({ page }) => {
    await setUpBudget(page);
    await tab(page, 'Home').click();
    // Home must be fully drawn (tall enough) before it can be scrolled; slow CI machines need a moment.
    await expect
      .poll(async () => page.evaluate(() => (window.scrollTo(0, 800), window.scrollY)))
      .toBeGreaterThan(100);
    for (const name of ['Budget', 'Expenses', 'Loans', 'Savings', 'Home'] as const) {
      await tab(page, name).click();
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
      await page.evaluate(() => window.scrollTo(0, 600));
    }
  });

  test('MK1: no badge under the name on Home; Settings shows the mark and credits the developer', async ({ page }) => {
    await tab(page, 'Home').click();
    await expect(page.locator('.page-header .stage-badge')).toHaveCount(0); // removed in 1.2.0 (owner's call)
    await tab(page, 'Settings').click();
    await settingsArea(page, 'Help and about');
    await expect(page.locator('.stage-badge').first()).toHaveText('MK1');
    const footer = page.locator('footer.app-footer');
    await expect(footer).toContainText('Developed by Youssef Gouda');
    await expect(footer).toContainText('Masrofy MK1 · Version 6.1.9');
    await expect(page.getByText(/alpha/i)).toHaveCount(0);
  });

  test('6.1.3: the look is on the first page, an old link to its page opens Settings, and Reminders stays out of a browser', async ({ page }) => {
    await page.goto('/settings/look');
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole('group', { name: 'Theme' }).getByRole('button')).toHaveCount(4);
    await expect(page.locator('.settings-menu').getByRole('link')).toHaveCount(4);
    await expect(page.locator('.settings-menu').getByRole('link', { name: /^Reminders/ })).toHaveCount(0);
  });

  test('6.1.3: the protection count follows the app lock', async ({ page }) => {
    await page.goto('/settings/account');
    await expect(page.locator('.page-sum .hero-value')).toHaveText('1 of 3 on'); // the email from signing up
    const lock = page.getByRole('switch', { name: /^App lock/ });
    await lock.click();
    const s = page.getByRole('dialog', { name: 'Set a PIN' });
    await page.keyboard.press('Escape'); // nothing set: the switch has not moved
    await expect(s).toHaveCount(0);
    await expect(lock).not.toBeChecked();
    await lock.click();
    await s.getByLabel('New PIN (4–6 digits)').fill('1234');
    await s.getByLabel('Repeat the PIN').fill('1234');
    await s.getByRole('button', { name: 'Turn on app lock' }).click();
    await expect(lock).toBeChecked();
    await expect(page.locator('.page-sum .hero-value')).toHaveText('2 of 3 on');
    await expect(page.getByRole('button', { name: 'Change PIN' })).toBeVisible();
  });

  test('backup downloads a JSON file', async ({ page }) => {
    await setUpBudget(page);
    await tab(page, 'Home').click();
    await tab(page, 'Settings').click();
    await settingsArea(page, 'Your data');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download backup' }).click()]);
    expect(dl.suggestedFilename()).toMatch(/^budget-me-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const file = await dl.path();
    const json = JSON.parse(readFileSync(file, 'utf8'));
    expect(json.app).toBe('student_budget');
    expect(json.tables.categories.map((c: { name: string }) => c.name)).toEqual(['Food', 'Uni']);
  });
});
