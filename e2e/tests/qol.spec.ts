import { expect, test, type Page } from '@playwright/test';
import { setUpBudget, sheet, signUpAndSkipTutorial, tab, settingsArea } from './helpers';

/** 1.2.0: log again, maths in amounts, icons, remembered filters, pull to refresh, merge repeats, rollover switch. */
async function addExpense(page: Page, amount: string, desc: string, category = 'Food') {
  await page.getByRole('button', { name: 'Add an expense' }).click();
  const f = sheet(page, 'Add expense');
  await f.getByLabel('Amount').fill(amount);
  await f.getByLabel('Category').selectOption({ label: category });
  await f.getByLabel(/What for/).fill(desc);
  await f.getByRole('button', { name: 'Add expense' }).click();
  await expect(f).toHaveCount(0);
}

test.describe('1.2.0 quality of life', () => {
  test.beforeEach(async ({ page }) => {
    await signUpAndSkipTutorial(page);
    await setUpBudget(page);
  });

  test('maths in the amount: 45+30 shows = 75 and saves 75; + − × ÷ keys appear while typing', async ({ page }) => {
    await tab(page, 'Expenses').click();
    await page.getByRole('button', { name: 'Add an expense' }).click();
    const f = sheet(page, 'Add expense');
    const amount = f.getByLabel('Amount');
    await amount.click();
    await amount.fill('45');
    await f.getByRole('button', { name: 'Plus' }).click();
    await expect(amount).toHaveValue('45+');
    await amount.pressSequentially('30');
    await expect(f.locator('.calc-result')).toHaveText('= 75 EGP');
    await f.getByLabel(/What for/).fill('Lunch for two');
    await expect(amount).toHaveValue('75'); // the sum is written out when you leave the field
    await f.getByRole('button', { name: 'Add expense' }).click();
    await expect(f).toHaveCount(0);
    await expect(page.locator('.list-item', { hasText: 'Lunch for two' })).toContainText('75 EGP');

    await page.getByRole('button', { name: 'Add an expense' }).click();
    const g = sheet(page, 'Add expense');
    await g.getByLabel('Amount').fill('10/0');
    await expect(g.locator('.calc-result')).toHaveText('Check the sum');
  });

  test('log again: an old expense copied to today in two taps', async ({ page }) => {
    await tab(page, 'Expenses').click();
    await addExpense(page, '12', 'Metro');
    await page.locator('.list-item', { hasText: 'Metro' }).locator('.list-main').click();
    const e = sheet(page, 'Edit expense');
    await e.getByRole('button', { name: 'Log again today' }).click();
    const copy = sheet(page, 'Add expense');
    await expect(copy.getByLabel('Amount')).toHaveValue('12');
    await expect(copy.getByLabel(/What for/)).toHaveValue('Metro');
    await copy.getByRole('button', { name: 'Add expense' }).click();
    // identical to the first one (same day): the usual check asks first
    await page.getByRole('alertdialog').getByRole('button', { name: 'Save anyway' }).click();
    await expect(copy).toHaveCount(0);
    await expect(page.locator('.list-item', { hasText: 'Metro' })).toHaveCount(2);
  });

  test('category icon and colour show in the lists', async ({ page }) => {
    await page.locator('.tank', { hasText: 'Food' }).click();
    const c = sheet(page, 'Edit category');
    await c.getByRole('radio', { name: 'Food' }).click();
    await c.getByRole('radio', { name: 'Colour 2' }).click(); // 4.1.4: colours are the theme's tones
    await expect(c.getByRole('radio', { name: 'Food' })).toHaveAttribute('aria-checked', 'true');
    await c.getByRole('button', { name: 'Save' }).click();
    await expect(c).toHaveCount(0);
    await expect(page.locator('.tank', { hasText: 'Food' }).locator('.row-name .avatar svg')).toBeVisible();

    await tab(page, 'Expenses').click();
    await addExpense(page, '30', 'Falafel');
    const avatar = page.locator('.list-item', { hasText: 'Falafel' }).locator('.cat-mark');
    await expect(avatar.locator('svg')).toBeVisible();
    await expect(avatar).toHaveCSS('background-color', 'rgb(201, 167, 192)'); // Racing Green's second tone #c9a7c0
  });

  test('Expenses filters are still there after visiting another tab, and can be cleared', async ({ page }) => {
    await tab(page, 'Expenses').click();
    await page.getByRole('button', { name: 'Filters' }).click();
    await page.getByRole('button', { name: 'All time' }).click();
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByLabel('Search expenses').fill('bus');
    await tab(page, 'Home').click();
    await tab(page, 'Expenses').click();
    await expect(page.getByRole('button', { name: 'All time' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByLabel('Search expenses')).toHaveValue('bus');
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page.getByRole('button', { name: 'This month' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByLabel('Search expenses')).toHaveCount(0);
  });

  test('pull down at the top of a page reloads the data', async ({ page }) => {
    await tab(page, 'Home').click();
    // A person pulls once the page has opened: Home shown, at the top, its entrance (3.12.0) and any closing sheet done.
    await expect(page.getByRole('region', { name: 'Total money' })).toBeVisible();
    await page.waitForFunction(() => window.scrollY === 0 && !document.querySelector('[aria-modal="true"], .is-leaving') && document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));
    const reload = page.waitForRequest((r) => r.url().includes('/api/state'), { timeout: 15_000 });
    // A finger pulling down 150 px from the top of the page.
    const gates = await page.evaluate(async () => {
      const at = (w: string) => `${w}: ${location.pathname} scrollY=${window.scrollY} modal=${!!document.querySelector('[aria-modal="true"]')} ptr=${!!document.querySelector('.ptr')}`;
      const log = [at('before')];
      const touch = (y: number) => new Touch({ identifier: 1, target: document.body, clientX: 180, clientY: y });
      const fire = (type: string, y: number) =>
        window.dispatchEvent(new TouchEvent(type, { touches: type === 'touchend' ? [] : [touch(y)], changedTouches: [touch(y)], bubbles: true }));
      fire('touchstart', 120);
      for (let y = 140; y <= 270; y += 26) fire('touchmove', y);
      await new Promise((r) => setTimeout(r, 50));
      log.push(at('pulled'));
      fire('touchend', 270);
      await new Promise((r) => setTimeout(r, 20));
      log.push(at('released'));
      return log.join(' | ');
    });
    await reload.catch((e) => {
      throw new Error(`no reload after the pull (${gates}): ${e}`);
    });
    await expect(page.locator('.ptr')).toHaveCount(0); // the spinner goes away when done
  });

  test('add quick repeats together (off by default; on: Transport 10 + 10 = 20)', async ({ page }) => {
    await page.getByRole('button', { name: 'Add a spending category' }).click();
    const c = sheet(page, 'New category');
    await c.getByLabel('Name').fill('Transport');
    await c.getByRole('button', { name: 'Save' }).click();
    await expect(c).toHaveCount(0);

    await tab(page, 'Home').click();
    await tab(page, 'Settings').click();
    await settingsArea(page, 'Your month');
    const merge = page.getByRole('switch', { name: /Add quick repeats together/ });
    await expect(merge).not.toBeChecked();
    await merge.check();
    await expect(merge).toBeChecked();

    await tab(page, 'Expenses').click();
    await addExpense(page, '10', 'Bus', 'Transport');
    await addExpense(page, '10', 'Bus', 'Transport');
    await expect(page.getByText('Added to your last Bus expense: now 20 EGP.')).toBeVisible();
    await expect(page.locator('.list-item', { hasText: 'Bus' })).toHaveCount(1);
    await expect(page.locator('.list-item', { hasText: 'Bus' })).toContainText('20 EGP');
  });

  test('carry over unspent budget: off by default, the switch is saved', async ({ page }) => {
    await tab(page, 'Home').click();
    await tab(page, 'Settings').click();
    await settingsArea(page, 'Your month');
    const roll = page.getByRole('switch', { name: /Carry over unspent budget/ });
    await expect(roll).not.toBeChecked();
    await roll.check();
    await page.reload();
    await expect(page.getByRole('switch', { name: /Carry over unspent budget/ })).toBeChecked();
  });

  test('language switch reads English, عربي, System', async ({ page }) => {
    await tab(page, 'Home').click();
    await tab(page, 'Settings').click();
    await settingsArea(page, 'Look and language');
    // 2.6.0: Language shares the "Look and language" card with Appearance: take the first segmented control
    const lang = page.getByRole('heading', { name: 'Language' }).locator('xpath=ancestor::section[1]').getByRole('tablist').first().getByRole('tab');
    await expect(lang).toHaveText(['English', 'عربي', 'System']);
  });
});
