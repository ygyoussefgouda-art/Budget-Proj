import { expect, test, type Page } from '@playwright/test';
import { confirmDialog, setUpBudget, sheet, signUpAndSkipTutorial, tab } from './helpers';

/** 6.1.10, what the critique found: nothing typed gets lost, the number pad never covers its amount, one number per thing. */

const api = (page: Page, method: string, url: string, body?: unknown) =>
  page.evaluate(
    async ([m, u, b]) => {
      const r = await fetch(`/api${u}`, { method: m as string, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'budget-me' }, body: b ? JSON.stringify(b) : undefined });
      return { status: r.status, json: await r.json().catch(() => null) };
    },
    [method, url, body] as const,
  );
const localDay = (page: Page, back = 0) => page.evaluate((n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('en-CA'); }, back);

test.beforeEach(async ({ page }) => {
  await signUpAndSkipTutorial(page, undefined, { Cash: '5000' });
});

test('closing a half-written expense asks first; an untouched one just closes, and focus goes back', async ({ page }) => {
  await setUpBudget(page);
  await tab(page, 'Home').click();
  const plus = page.getByRole('button', { name: 'New expense' });
  const f = sheet(page, 'Add expense');

  await plus.click();
  await expect(f.getByLabel('Type it')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(f).toHaveCount(0);
  await expect(plus).toBeFocused();

  await plus.click();
  await f.getByLabel('Type it').fill('45 coffee');
  await page.keyboard.press('Escape');
  await confirmDialog(page, 'Keep editing');
  await expect(f.getByLabel('Type it')).toHaveValue('45 coffee');
  await page.mouse.click(200, 12); // the dimmed page above the form (a real tap: a form that is fading out is still in the page)
  await confirmDialog(page, 'Throw it away');
  await expect(f).toHaveCount(0);
  await expect(plus).toBeFocused();
});

test('the number pad shows the amount and leaves its field in sight; Tab goes on to the next field', async ({ page }) => {
  await setUpBudget(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await tab(page, 'Home').click();
  await page.getByRole('button', { name: 'New expense' }).click();
  const f = sheet(page, 'Add expense');
  const amount = f.getByLabel(/^Amount/).first();
  await amount.tap();
  const pad = f.getByRole('group', { name: 'Number pad' });
  await expect(pad).toBeVisible();
  for (const k of ['1', '2', '5', '0']) await pad.getByRole('button', { name: k, exact: true }).tap();
  await expect(pad.locator('.numpad-total')).toHaveText(/1,250\s*EGP/);
  await expect(async () => {
    const field = (await amount.boundingBox())!;
    const top = (await pad.boundingBox())!.y;
    expect(field.y).toBeGreaterThanOrEqual(0);
    expect(field.y + field.height).toBeLessThanOrEqual(top);
  }).toPass({ timeout: 5000 });
  await page.keyboard.press('Tab');
  await expect(pad).toHaveCount(0);
  await expect(f.getByLabel('Category')).toBeFocused();
});

test('the look back at last month never opens over a form', async ({ page }) => {
  await setUpBudget(page);
  const prev = await page.evaluate(() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.toLocaleDateString('en-CA').slice(0, 7); });
  expect((await api(page, 'PUT', `/budget/${prev}`, { income: 200000, uniDays: 0, uniWeeks: 0, uniCost: 0, savePlan: 0, loanPlan: 0 })).status).toBe(200);
  await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('bm-wrapup')).forEach((k) => localStorage.removeItem(k)));
  let letGo = () => {};
  const held = new Promise<void>((r) => (letGo = r));
  await page.route('**/api/reports/compare**', async (r) => (await held, r.continue()));
  await page.goto('/');
  await page.getByRole('button', { name: 'New expense' }).click();
  const f = sheet(page, 'Add expense');
  await f.getByLabel('Type it').fill('45 cof');
  const answered = page.waitForResponse('**/api/reports/compare**');
  letGo();
  await answered;
  await page.waitForTimeout(600);
  const wrap = page.getByRole('dialog', { name: /How .* went/ });
  await expect(wrap).toHaveCount(0);
  await expect(f.getByLabel('Type it')).toBeFocused();
  await page.keyboard.press('Escape');
  await confirmDialog(page, 'Throw it away');
  await tab(page, 'Budget').click();
  await tab(page, 'Home').click();
  await expect(wrap).toBeVisible();
});

test('Home says the day first, and the same week and the same goal read the same everywhere', async ({ page }) => {
  await setUpBudget(page);
  const cats = (await api(page, 'GET', `/state?month=${(await localDay(page)).slice(0, 7)}`)).json;
  const food = (cats.categories as { id: number; name: string }[]).find((c) => c.name === 'Food')!.id;
  for (const [back, amount] of [[0, 4000], [6, 6000], [7, 90000]]) {
    expect((await api(page, 'POST', '/expenses?force=1', { date: await localDay(page, back), categoryId: food, amount })).status).toBe(201);
  }
  await tab(page, 'Savings').click();
  await page.getByRole('button', { name: 'Add a goal' }).click();
  const g = sheet(page, 'New savings goal');
  await g.getByLabel('Saving for').fill('Laptop');
  await g.getByLabel('Target amount').fill('1000');
  await g.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Open Laptop' }).click();
  await page.getByRole('button', { name: 'Put money in' }).first().click();
  const d = sheet(page, 'Add to savings');
  await d.getByLabel('Amount').fill('546');
  await d.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('54% there')).toBeVisible();
  await tab(page, 'Home').click();
  const day = page.locator('.tide-perday strong');
  await expect(day).toHaveText(/[\d,]+\s*EGP/);
  expect(await day.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBe(28);
  await expect(page.getByRole('img', { name: /last 7 days: 100\sEGP in total/ })).toBeVisible();
  await expect(page.locator('.goal-pct')).toHaveText('54%');
  await tab(page, 'Savings').click();
  await expect(page.getByText('54%').first()).toBeVisible();
});
