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
    await expect(alert).toContainText('Masrofy MK1 · Version 5.5.5');
    const body = (await report).postDataJSON();
    expect(body).toMatchObject({ kind: 'render', version: '5.5.5' });
    expect(body.message).toBeTruthy();

    // Fixed data + Reload = the app is back.
    await page.unroute('**/api/state**');
    await alert.getByRole('button', { name: 'Reload' }).click();
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  });

  test('GET /api/version is public', async ({ request }) => {
    const r = await request.get('/api/version');
    expect(r.ok()).toBe(true);
    expect(await r.json()).toEqual({ web: '5.5.5', api: '5.5.5', minNativeVersionCode: 0 });
  });

  test('when the server has a newer version, the app switches by itself, with no bar and no reload loop', async ({ page }) => {
    // 5.5.4 (owner): no "A new version is ready / Reload" bar; the switch happens when the app is in the background.
    await signUpAndSkipTutorial(page);
    await tab(page, 'Home').click();
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.route('**/api/version', (r) =>
      r.fulfill({ status: 200, contentType: 'application/json', body: '{"web":"9.9.9","api":"9.9.9","minNativeVersionCode":0}' }),
    );
    // The page going to the background / coming back (the test can't really hide the tab).
    const setShown = (shown: boolean) =>
      page.evaluate((v) => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (v ? 'visible' : 'hidden') });
        document.dispatchEvent(new Event('visibilitychange'));
      }, shown);
    const marker = () => page.evaluate(() => (window as unknown as { marker?: number }).marker);
    await page.evaluate(() => ((window as unknown as { marker: number }).marker = 1));
    // Coming back makes the app check; it finds 9.9.9 but switches nothing while it is on screen.
    await setShown(true);
    await page.waitForTimeout(1500);
    expect(await marker()).toBe(1);
    // A sheet is open when the app goes to the background: no switch, so nothing typed is lost.
    await page.getByRole('button', { name: 'Expense', exact: true }).click();
    const add = page.getByRole('dialog');
    await expect(add).toBeVisible();
    await setShown(false);
    await page.waitForTimeout(1500);
    expect(await marker()).toBe(1);
    await setShown(true);
    await add.getByRole('button', { name: 'Close' }).click();
    await expect(add).toHaveCount(0);
    // In the background with nothing open: it switches by itself.
    const reloaded = page.waitForEvent('load');
    await setShown(false);
    await reloaded;
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await expect(page.getByText('A new version is ready.')).toHaveCount(0);
    // Still "newer" (a stale cache): it must not reload again in this tab.
    await page.evaluate(() => ((window as unknown as { marker: number }).marker = 2));
    await setShown(true);
    await page.waitForTimeout(1500);
    await setShown(false);
    await page.waitForTimeout(1500);
    expect(await marker()).toBe(2);  });
});
