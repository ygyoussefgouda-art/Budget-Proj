import { expect, test, type Page } from '@playwright/test';
import { isFirstOfMonth, setUpBudget, sheet, signUpAndSkipTutorial, tab } from './helpers';

/** The tide (owner's pick): Home's water stands at the share of the income left, and Add expense shows it before saving. */

/** How far down the water has gone, in pixels. */
const waterTop = (page: Page, within: string) =>
  page.locator(`${within} .tide-water`).evaluate((el) => new DOMMatrix((el as HTMLElement).style.transform).m42);

const add = async (page: Page, amount: string) => {
  await page.getByRole('button', { name: 'New expense' }).click();
  const f = sheet(page, 'Add expense');
  await f.getByLabel('Category').selectOption({ label: 'Food' });
  await f.getByLabel('Amount').fill(amount);
  return f;
};

test.describe('the tide', () => {
  test.beforeEach(async ({ page }) => {
    // 5,000 in the account, the same as the month's income. On the 1st that income lands in the new account by itself.
    await signUpAndSkipTutorial(page, undefined, { Cash: isFirstOfMonth() ? '0' : '5000' });
    await setUpBudget(page); // income 5,000
    await tab(page, 'Home').click();
  });

  test('the water falls with an expense, and Add expense shows where it will stand first', async ({ page }) => {
    const home = page.locator('.tide');
    await expect(home.getByRole('img', { name: '100% of your income left' })).toBeVisible();
    const before = await waterTop(page, '.tide');

    const f = await add(page, '2000');
    const preview = f.locator('.left-strip');
    await expect(preview).toContainText(/3,000\sEGP/);
    await expect(preview).toContainText('left after this');
    await expect(preview.getByRole('img', { name: '60% of your income left' })).toBeVisible();
    // A plan spends nothing yet, so there is no "after this" to show
    await f.getByText('Plan', { exact: true }).click();
    await expect(preview).toHaveCount(0);
    await f.getByText('Spent', { exact: true }).click();
    await expect(preview).toBeVisible();
    await f.getByRole('button', { name: 'Add expense' }).click();
    await expect(f).toHaveCount(0);

    await expect(home.getByRole('img', { name: '60% of your income left' })).toBeVisible();
    expect(await waterTop(page, '.tide')).toBeGreaterThan(before);
    await expect(home).toContainText('Even pace');
  });

  test('over budget, the water is gone and the words say so', async ({ page }) => {
    const f = await add(page, '5400');
    await expect(f.locator('.left-strip')).toContainText('over this month');
    await f.getByRole('button', { name: 'Add expense' }).click();
    const home = page.locator('.tide');
    await expect(home.getByRole('img', { name: '0% of your income left' })).toBeVisible();
    await expect(home).toContainText(/400\sEGP/);
    await expect(home).toContainText('over your budget');
    await expect(home).not.toContainText('to spend');
  });

  test('the waves drift, rest behind a sheet, and stand still with reduced motion', async ({ page }) => {
    const x = () => page.locator('.tide .tide-drift').first().evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41);
    const a = await x();
    await expect.poll(x).not.toBe(a);
    // 6.1.9: three lines, each on its own: the middle one drifts the other way, the deepest the same way but slower
    const lines = page.locator('.tide .tide-drift');
    await expect(lines).toHaveCount(3);
    const at = () => lines.evaluateAll((els) => els.map((el) => new DOMMatrix(getComputedStyle(el).transform).m41));
    await expect(async () => {
      const before = await at();
      await page.waitForTimeout(500);
      const moved = (await at()).map((v, i) => v - before[i]);
      expect(moved[0]).toBeLessThan(0);
      expect(moved[1]).toBeGreaterThan(0);
      expect(moved[2]).toBeLessThan(0);
      expect(moved[2]).toBeGreaterThan(moved[0]);
    }).toPass(); // again if a loop happened to start over in between
    const wave = page.locator('.tide .tide-drift').first();
    await page.getByRole('button', { name: 'New expense' }).click();
    await expect(wave).toHaveCSS('animation-play-state', 'paused');
    await expect(sheet(page, 'Add expense').locator('.tide-drift')).toHaveCount(0); // 6.1.11: a fine line there, no water
    await sheet(page, 'Add expense').getByRole('button', { name: 'Close' }).click();
    await expect(wave).toHaveCSS('animation-play-state', /^running/); // drift and rise, so it says it twice
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(wave).toHaveCSS('animation-name', 'none');
  });
  test('a saved expense shows a check, and the digits land on the new amount', async ({ page }) => {
    const f = await add(page, '250');
    await f.getByRole('button', { name: 'Add expense' }).click();
    await expect(f.getByRole('status').filter({ hasText: 'Added' })).toBeVisible();
    await expect(f).toHaveCount(0);
    await expect(page.locator('.tide .hero-value')).toHaveText(/^4,750\sEGP$/);
  });

  test('with reduced motion the new amount is simply there', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const f = await add(page, '250');
    await f.getByRole('button', { name: 'Add expense' }).click();
    await expect(f).toHaveCount(0);
    await expect(page.locator('.tide .hero-value')).toHaveText(/^4,750\sEGP$/);
  });

  test('in Arabic the water reaches both edges, and stays there while the waves drift', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('bm-lang', 'ar'));
    await page.reload();
    await expect(page.locator('.tide-left')).toBeVisible();
    await page.waitForTimeout(5000); // it used to slide away about 11px a second
    const box = (await page.locator('.tide-sea').boundingBox())!;
    const strip = await page.screenshot({ clip: { x: box.x, y: box.y + box.height * 0.9, width: box.width, height: 3 } });
    // Racing Green's water has far more green than the page behind it
    const wet = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext('2d')!;
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 1, img.width, 1).data;
      let n = 0;
      for (let x = 0; x < img.width; x++) if (d[x * 4 + 1] > 45) n++;
      return n / img.width;
    }, strip.toString('base64'));
    expect(wet).toBeGreaterThan(0.99);
  });

  test('in Arabic the big number still reads left to right', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('bm-lang', 'ar'));
    await page.reload();
    const x = await page.locator('.tide .roll-d').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().x));
    expect(x.length).toBe(4);
    expect(x).toEqual([...x].sort((a, b) => a - b));
  });

  test('an expense opens from its row and folds back; a goal is a tank that fills', async ({ page }) => {
    const f = await add(page, '85');
    await f.getByRole('button', { name: 'Add expense' }).click();
    await expect(f).toHaveCount(0);
    await tab(page, 'Expenses').click();
    const row = page.locator('.list-item .list-main').first();
    await row.click();
    const e = sheet(page, 'Edit expense');
    await expect(e.getByLabel('Amount')).toHaveValue('85');
    await expect(page.locator('.row-twin')).toHaveCount(0); // the travelling copy is gone
    await page.keyboard.press('Escape');
    await expect(e).toHaveCount(0);
    await expect(page.locator('.backdrop')).toHaveCount(0);
    await expect(row).toBeVisible();

    await tab(page, 'Savings').click();
    await page.getByRole('button', { name: 'Add a goal' }).click();
    const g = sheet(page, 'New savings goal');
    await g.getByLabel('Saving for').fill('Laptop');
    await g.getByLabel('Target amount').fill('1000');
    await g.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('button', { name: 'Open Laptop' }).click();
    const level = () => page.locator('.goal-tank.is-wide .goal-water').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42);
    const empty = await level();
    await page.getByRole('button', { name: 'Put money in' }).first().click();
    const d = sheet(page, 'Add to savings');
    await d.getByLabel('Amount').fill('500');
    await d.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('50% there')).toBeVisible();
    await expect.poll(level).toBeLessThan(empty - 40);
  });

  test('Expenses is a ledger: the day in the margin, its total beside it', async ({ page }) => {
    for (const n of ['85', '40']) {
      const f = await add(page, n);
      await f.getByLabel(/What for/).fill(`Snack ${n}`);
      await f.getByRole('button', { name: 'Add expense' }).click();
      await expect(f).toHaveCount(0);
    }
    await tab(page, 'Expenses').click();
    const day = page.getByRole('region', { name: 'Today' });
    await expect(day.locator('.day-mark strong')).toHaveText(String(await page.evaluate(() => new Date().getDate()))); // the phone's day, not the test machine's
    await expect(day.locator('.day-sum')).toContainText(/Today\s*125\sEGP/);
    await expect(day.locator('.list-item')).toHaveCount(2);
  });
});
