import { expect, test } from '@playwright/test';
import { signUpAndSkipTutorial, tab } from './helpers';

test.describe('0.6.0: crash screen, version and update prompt', () => {
  test('a screen that crashes shows "Something went wrong" with Reload, and reports it', async ({ page }) => {
    await signUpAndSkipTutorial(page);
    // Break the data the app draws from, so rendering throws.
    await page.route('**/api/state**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"categories":42}' }));
    const report = page.waitForRequest((r) => r.url().endsWith('/api/client-errors') && r.method() === 'POST');
    // Drop the offline copy, so the app really asks the server (and gets the broken data).
    await page.evaluate(() => new Promise((r) => { const d = indexedDB.deleteDatabase('budget-me-cache'); d.onsuccess = d.onerror = d.onblocked = () => r(null); }));
    await page.reload();

    const alert = page.getByRole('alert');
    await expect(alert.getByRole('heading', { name: 'Something went wrong' })).toBeVisible();
    await expect(alert).toContainText('Masrofy MK1 · Version 5.5.4');
    const body = (await report).postDataJSON();
    expect(body).toMatchObject({ kind: 'render', version: '5.5.4' });
    expect(body.message).toBeTruthy();

    // Fixed data + Reload = the app is back.
    await page.unroute('**/api/state**');
    await alert.getByRole('button', { name: 'Reload' }).click();
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  });

  test('GET /api/version is public', async ({ request }) => {
    const r = await request.get('/api/version');
    expect(r.ok()).toBe(true);
    expect(await r.json()).toEqual({ web: '5.5.4', api: '5.5.4', minNativeVersionCode: 0 });
  });

  test('when the server has a newer version, the app switches by itself, with no bar and no reload loop', async ({ page }) => {
    // 5.5.4 (owner): no "A new version is ready / Reload" bar; the switch happens at a quiet moment.
    await signUpAndSkipTutorial(page);
    await tab(page, 'Home').click();
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.route('**/api/version', (r) =>
      r.fulfill({ status: 200, contentType: 'application/json', body: '{"web":"9.9.9","api":"9.9.9","minNativeVersionCode":0}' }),
    );
    // A sheet is open: no switch, so nothing typed is lost.
    await page.evaluate(() => ((window as unknown as { marker: number }).marker = 1));
    await page.getByRole('button', { name: 'Expense', exact: true }).click();
    const add = page.getByRole('dialog');
    await expect(add).toBeVisible();
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForTimeout(2000);
    expect(await page.evaluate(() => (window as unknown as { marker?: number }).marker)).toBe(1);
    await add.getByRole('button', { name: 'Close' }).click();
    await expect(add).toHaveCount(0);
    // The app checks when it comes back to the screen; coming back opens a quiet window.
    const reloaded = page.waitForEvent('load');
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await reloaded;
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await expect(page.getByText('A new version is ready.')).toHaveCount(0);
    // Still "newer" (a stale cache): it must not reload again in this tab.
    await page.evaluate(() => ((window as unknown as { marker: number }).marker = 2));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForTimeout(2000);
    expect(await page.evaluate(() => (window as unknown as { marker?: number }).marker)).toBe(2);
  });
});
