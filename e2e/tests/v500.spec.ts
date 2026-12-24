import { expect, test, type Page } from '@playwright/test';
import { confirmDialog, setUpBudget, signUpAndSkipTutorial } from './helpers';

/**
 * 5.0.0: import a bank statement. Payment alerts came with it and went in 6.1.0: an Android app from before that is
 * told to stop listening. The Android side is mocked here (a fake BudgetNative plugin).
 */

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

const csv = (today: string) =>
  ['Date,Description,Debit,Credit,Balance', `${today},POS CAFE NILE,85.50,,1000`, `${today},SALARY,,5000,6000`, `${today},UBER TRIP,120,,5880`, ',Opening balance,,,1000'].join('\n');

test('import a statement: review, add, nothing twice, undo', async ({ page }) => {
  await signUpAndSkipTutorial(page);
  await setUpBudget(page);
  const today = await page.evaluate(() => new Date().toLocaleDateString('en-CA'));
  const file = { name: 'statement.csv', mimeType: 'text/csv', buffer: Buffer.from(csv(today)) };

  await page.goto('/import');
  await page.locator('input[type=file]').setInputFiles(file);
  await expect(page.getByText('POS CAFE NILE')).toBeVisible();
  await expect(page.getByText('SALARY')).toBeVisible();
  // Every expense needs a category: "Category for the rest" fills them.
  const rest = page.getByLabel('Category for the rest');
  await rest.selectOption({ index: 1 });
  await page.getByRole('button', { name: /^Add 2 expenses and 1 income/ }).click();
  await expect(page.getByText(/added/i).first()).toBeVisible();
  const list = await call(page, 'GET', '/imports');
  expect(list.json.imports[0]).toMatchObject({ expenses: 2, incomes: 1 });

  // The same file again: every row is already in, nothing ticked.
  await page.goto('/import');
  await page.locator('input[type=file]').setInputFiles(file);
  await expect(page.getByText('Already imported').first()).toBeVisible();

  // Undo the whole import from "Recent imports".
  await page.goto('/import');
  await page.getByRole('button', { name: 'Undo' }).first().click();
  await confirmDialog(page, /Undo/);
  await expect.poll(async () => (await call(page, 'GET', '/imports')).json.imports.length).toBe(0);
});

/** A fake Android app of this version; what the page asks BudgetNative to do lands in window.__calls. */
async function mockAndroid(page: Page, versionCode: number) {
  await page.addInitScript((versionCode) => {
    const w = window as unknown as Record<string, unknown>;
    const calls: { m: string; o: unknown }[] = [];
    w.__calls = calls;
    const method = (name: string) => ({ name, rtype: 'promise' });
    const listen = [{ name: 'addListener', rtype: 'callback' }, method('removeListener')];
    const alerts = versionCode < 34 ? ['setCaptureSources', 'clearCaptures'] : [];
    const names: Record<string, string[]> = {
      BudgetNative: ['getInstalledVersion', 'cleanup', 'updateWidget', 'setAppIcon', 'canInstall', 'biometricStatus', 'openAppSettings', 'setQuickAddNotice', 'requestAddTile', ...alerts],
      App: ['minimizeApp', 'exitApp'],
      LocalNotifications: ['schedule', 'cancel', 'getPending', 'checkPermissions', 'requestPermissions'],
      Haptics: ['impact', 'notification'],
      Camera: ['checkPermissions', 'requestPermissions'],
    };
    w.CapacitorCustomPlatform = { name: 'android' };
    w.Capacitor = {
      PluginHeaders: Object.entries(names).map(([name, m]) => ({ name, methods: [...m.map(method), ...listen] })),
      nativeCallback: () => String(Math.random()),
      nativePromise: async (plugin: string, m: string, o: unknown) => {
        if (m === 'checkPermissions' || m === 'requestPermissions') return { display: 'granted', camera: 'granted', photos: 'granted' };
        if (plugin !== 'BudgetNative') return m === 'getPending' ? { notifications: [] } : {};
        calls.push({ m, o });
        if (m === 'getInstalledVersion') return { versionCode, versionName: 'test' };
        if (m === 'biometricStatus') return { available: false, reason: 'unavailable' };
        if (m === 'canInstall') return { value: true };
        return {};
      },
    };
  }, versionCode);
}

for (const [name, versionCode, told] of [['an older app is told to stop and forget', 33, true], ['the new app has nothing to stop', 34, false]] as const)
  test(`6.1.0: payment alerts are gone: ${name}`, async ({ page }) => {
    await signUpAndSkipTutorial(page);
    await setUpBudget(page);
    const uid = (await call(page, 'GET', '/auth/me')).json.user.id as number;
    await page.evaluate((uid) => {
      localStorage.setItem(`bm-permissions-seen:${uid}`, '1');
      localStorage.setItem(`bm-capture:${uid}`, JSON.stringify({ enabled: true, sources: [{ id: 'sms:MyBank', kind: 'sms', match: 'MyBank', label: 'My bank', accountId: null, enabled: true }] }));
    }, uid);
    await mockAndroid(page, versionCode);
    await page.goto('/settings');
    await expect(page.getByRole('link', { name: /Your data/ })).toBeVisible();
    await expect(page.getByText('Payment alerts')).toHaveCount(0);

    // What this phone was set to listen to is forgotten either way; only the older app has something to switch off.
    await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), `bm-capture:${uid}`)).toBeNull();
    const calls = await page.evaluate(() => (window as unknown as { __calls: { m: string; o: unknown }[] }).__calls);
    expect(calls.filter((c) => c.m === 'setCaptureSources').map((c) => c.o)).toEqual(told ? [{ packages: [], senders: [] }] : []);
    expect(calls.some((c) => c.m === 'clearCaptures')).toBe(told);
  });
