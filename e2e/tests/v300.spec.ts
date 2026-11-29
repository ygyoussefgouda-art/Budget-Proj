import { expect, test, type Page } from '@playwright/test';
import { setUpBudget, sheet, signUpAndSkipTutorial, tab } from './helpers';

/** A same-origin API call from the page (session cookie + CSRF header, like the app). */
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

test.describe('3.0.0: smart forecast', () => {
  test.beforeEach(async ({ page }) => {
    await signUpAndSkipTutorial(page);
    await setUpBudget(page); // income 5,000; Food 1,500
  });

  test('Home says where the month is heading, and the sheet shows how', async ({ page }) => {
    const now = new Date();
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevMonth = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const state = await call(page, 'GET', `/state?month=${today.slice(0, 7)}`);
    const food = state.json.categories.find((c: { name: string }) => c.name === 'Food').id;
    // History: last month from its 1st (more than two weeks to lean on), and spending today
    for (const d of ['01', '10', '20']) {
      expect((await call(page, 'POST', '/expenses?force=1', { date: `${prevMonth}-${d}`, categoryId: food, amount: 6_000 })).status).toBeLessThan(300);
    }
    expect((await call(page, 'POST', '/expenses?force=1', { date: today, categoryId: food, amount: 4_000 })).status).toBeLessThan(300);

    await page.reload();
    await tab(page, 'Home').click();
    const line = page.locator('.forecast-line');
    // Unless today is the month's last day (nothing left to forecast)
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    test.skip(now.getDate() === lastDay, 'nothing left to forecast on the last day of the month');
    await expect(line).toBeVisible();
    await expect(line).toContainText(/At this pace (you'll have about .+ left on|the money runs out around)/);

    await line.click();
    const s = sheet(page, "This month's forecast");
    await expect(s).toBeVisible();
    await expect(s).toContainText('Money left now');
    await expect(s).toContainText('Everyday spending');
    await expect(s).toContainText(/About (left on|short by)/);
    await expect(s.locator('.forecast-top li', { hasText: 'Food' })).toContainText(/Keep it to .+ a day/);
    await s.getByRole('button', { name: 'Done' }).click();
    await expect(s).toHaveCount(0);
  });

  test('Budget: a category heading over its budget gets a pace marker and a note', async ({ page }) => {
    // Keep "today" about a week into the budget month, whatever the date, so there is a month left to forecast.
    const now = new Date();
    const d = now.getDate();
    const startDay = d > 7 ? d - 6 : 1;
    expect((await call(page, 'PUT', '/settings', { monthStartDay: startDay })).status).toBe(200);
    const ymd = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    const today = ymd(now);
    const history = ymd(new Date(now.getFullYear(), now.getMonth(), startDay - 20));
    const state = await call(page, 'GET', `/state?month=${today.slice(0, 7)}`);
    const food = state.json.categories.find((c: { name: string }) => c.name === 'Food').id;
    expect((await call(page, 'POST', '/expenses?force=1', { date: history, categoryId: food, amount: 6_000 })).status).toBeLessThan(300);
    // 1,200 of Food's 1,500 already spent this early: at this pace it goes well over
    for (let i = 0; i < 3; i++) {
      expect((await call(page, 'POST', '/expenses?force=1', { date: today, categoryId: food, amount: 40_000 })).status).toBeLessThan(300);
    }
    // Written behind the app's back: drop its offline copy (fresh for 30 s) so the reload shows the new numbers.
    await page.evaluate(() => indexedDB.deleteDatabase('budget-me-cache'));
    await page.reload();
    await tab(page, 'Budget').click();
    const row = page.locator('.cat-row', { hasText: 'Food' });
    await expect(row.locator('.pace-mark')).toBeVisible();
    await expect(row.locator('.pace-note')).toContainText(/On pace to go over by about/);
  });

  test('a brand-new account with nothing to go on sees no forecast', async ({ page }) => {
    await tab(page, 'Home').click();
    await expect(page.locator('.home-band')).toBeVisible();
    await expect(page.locator('.forecast-line')).toHaveCount(0);
    await tab(page, 'Budget').click();
    await expect(page.locator('.pace-note')).toHaveCount(0);
  });
});

test.describe('3.0.0: Reports → Patterns', () => {
  test('spots a payment that repeats every month, and "Make recurring" turns it into one', async ({ page }) => {
    await signUpAndSkipTutorial(page);
    await setUpBudget(page);
    const now = new Date();
    const state = await call(page, 'GET', `/state?month=${now.toISOString().slice(0, 7)}`);
    const food = state.json.categories.find((c: { name: string }) => c.name === 'Food').id;
    for (const n of [1, 2, 3]) {
      const m = new Date(now.getFullYear(), now.getMonth() - n, 5);
      const date = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}-05`;
      expect((await call(page, 'POST', '/expenses?force=1', { date, categoryId: food, amount: 25_000, description: 'Gym' })).status).toBeLessThan(300);
    }

    await page.reload();
    await tab(page, 'Home').click();
    await page.getByRole('button', { name: 'Reports' }).click();
    const card = page.locator('.patterns-card');
    await expect(card.getByRole('heading', { name: 'Patterns' })).toBeVisible();
    const fact = card.locator('.pattern-fact', { hasText: 'Gym' });
    await expect(fact).toContainText('came up in 3 of the last 4 months');
    await fact.getByRole('button', { name: 'Make recurring' }).click();
    await expect(page.getByText('Gym is now a recurring expense.')).toBeVisible();
    await expect(card.locator('.pattern-fact', { hasText: 'Gym' })).toHaveCount(0);

    const rules = await call(page, 'GET', '/recurring');
    expect(rules.json.rules).toEqual([expect.objectContaining({ description: 'Gym', amount: 25_000, day: 5, autoAdd: false })]);
  });
});
