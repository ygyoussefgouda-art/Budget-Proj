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
    await settingsArea(page, 'Look and language');
    await page.getByRole('tab', { name: 'عربي' }).click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.getByRole('heading', { name: 'الشكل واللغة' })).toBeVisible(); // 3.6.0: the area's own title

    // Survives a reload (saved on the device) and the tabs are Egyptian Arabic
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    const nav = page.getByRole('navigation');
    await expect(nav).toContainText('المصاريف');
    await expect(nav).toContainText('الميزانية');
    await expect(nav).toContainText('المزيد'); // 2.0.0: Savings and Loans are under More

    await page.getByRole('tab', { name: 'English' }).click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.getByRole('heading', { name: 'Look and language' })).toBeVisible();
  });

  test('3.4.0: a theme (Saffron since 5.5.0) changes the app at once, has a light version, and is saved on the account', async ({ page }) => {
    await setUpBudget(page); // Home shows the coloured band once there is an income
    await tab(page, 'Home').click();
    // The band is British racing green by default
    await expect(page.locator('.tide-water')).toHaveCSS('background-color', 'rgb(0, 66, 37)');
    await tab(page, 'Settings').click();
    await settingsArea(page, 'Look and language');
    const html = page.locator('html');
    const picker = page.getByRole('group', { name: 'Theme' });
    await expect(picker.getByRole('button')).toHaveCount(5); // 3.9.11: Denim replaced Midnight Ink, Aubergine Ink replaced Velvet, Sea Glass added (Aero gone in 3.6.9); 5.0.7 Espresso removed; 5.5.0 Saffron replaced Aubergine Ink
    await expect(picker.getByRole('button', { name: /Aero|Midnight|Velvet|Espresso|Aubergine/ })).toHaveCount(0);
    await picker.getByRole('button', { name: 'Cobalt' }).click(); // 5.0.8: Sea Glass renamed Cobalt
    await expect(html).toHaveAttribute('data-look', 'sea-glass');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#05091a'); // 5.0.8 Cobalt and cadmium
    await picker.getByRole('button', { name: 'Denim' }).click();
    await expect(html).toHaveAttribute('data-look', 'denim');
    await expect(page.locator('.tab-add')).toHaveCSS('background-color', 'rgb(236, 227, 207)'); // 5.0.7 Denim's ecru buttons
    // A device that still remembers Midnight Ink or Espresso (both removed) opens in Denim, loading screen included
    for (const gone of ['midnight-ink', 'espresso']) {
      await page.evaluate((v) => localStorage.setItem('sb-look', v), gone);
      await page.reload();
      await expect(html).toHaveAttribute('data-look', 'denim');
    }
    await picker.getByRole('button', { name: 'Racing Green' }).click();
    await expect(picker.getByRole('button', { name: 'Racing Green' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Accent colour', { exact: true })).toHaveCount(0); // accents are gone
    await expect(html).not.toHaveAttribute('data-look', /./);

    await picker.getByRole('button', { name: 'Saffron' }).click();
    await expect(html).toHaveAttribute('data-look', 'saffron');
    await expect(picker.getByRole('button', { name: 'Saffron' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.tab-add')).toHaveCSS('background-image', /linear-gradient\(135deg, rgb\(255, 217, 120\)/); // 5.5.0 Saffron's golden +
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#120b04');

    // A device that still remembers Aubergine Ink (gone in 5.5.0) paints Saffron first
    await page.evaluate(() => localStorage.setItem('sb-look', 'aubergine'));
    await page.reload();
    await expect(html).toHaveAttribute('data-look', 'saffron');
    // It lives on the account, not only on this device: forget the device copy and it comes back
    await page.evaluate(() => localStorage.removeItem('sb-look'));
    await page.reload();
    await expect(html).toHaveAttribute('data-look', 'saffron');

    // Saffron has a light version: same band colour, its own light page
    await page.getByRole('tab', { name: 'Light' }).click();
    await expect(html).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#faf5ec');
    await tab(page, 'Home').click();
    await expect(page.locator('.tide-water')).toHaveCSS('background-color', 'rgb(127, 68, 5)');
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(250, 245, 236)');

    await tab(page, 'Settings').click();
    await settingsArea(page, 'Look and language');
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
    await settingsArea(page, 'Look and language');
    await page.getByRole('tab', { name: 'Light' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bg).toBe('rgb(238, 242, 239)'); // #eef2ef (2.8.1 Racing Green light page)
    await page.getByRole('tab', { name: 'Dark', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(9, 17, 13)'); // #09110d (2.8.1 deep night green)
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
    await expect(page.locator('.tide-perday')).toHaveText(/^You can spend .+ a day until/);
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
    await expect(page.locator('.tide-perday')).toHaveText(/^Day off\. .+ a day on your other days until/);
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
    await expect(footer).toContainText('Masrofy MK1 · Version 5.6.2');
    await expect(page.getByText(/alpha/i)).toHaveCount(0);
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
