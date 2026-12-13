import { expect, test, type Page } from '@playwright/test';
import { confirmDialog, setUpBudget, sheet, signUpAndSkipTutorial } from './helpers';

/**
 * 5.0.0 (owner: "plan everything" after asking about InstaPay, Vodafone Cash and banks): import a bank statement,
 * and payments found in bank and wallet alerts. The Android side is mocked here (a fake BudgetNative plugin).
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

/** A fake Android app: BudgetNative answers from window.__alerts, the other plugins say yes or nothing. */
async function mockAndroid(page: Page, alerts: { id: string; kind: 'app' | 'sms'; source: string; text: string; time: number }[]) {
  await page.addInitScript((alerts) => {
    const w = window as unknown as Record<string, unknown>;
    w.__alerts = alerts;
    w.__sources = null;
    const method = (name: string) => ({ name, rtype: 'promise' });
    const listen = [{ name: 'addListener', rtype: 'callback' }, method('removeListener')];
    const names: Record<string, string[]> = {
      BudgetNative: ['getInstalledVersion', 'cleanup', 'captureStatus', 'openNotificationAccess', 'requestSms', 'setCaptureSources', 'recentApps', 'takeCaptures', 'ackCaptures', 'clearCaptures', 'updateWidget', 'setAppIcon', 'canInstall', 'biometricStatus', 'openAppSettings'],
      App: ['minimizeApp', 'exitApp'],
      LocalNotifications: ['schedule', 'cancel', 'getPending', 'checkPermissions', 'requestPermissions'],
      Haptics: ['impact', 'notification'],
      Camera: ['checkPermissions', 'requestPermissions'],
    };
    w.CapacitorCustomPlatform = { name: 'android' };
    w.Capacitor = {
      PluginHeaders: Object.entries(names).map(([name, m]) => ({ name, methods: [...m.map(method), ...listen] })),
      nativeCallback: () => String(Math.random()),
      nativePromise: async (plugin: string, m: string, o: { ids?: string[]; packages?: string[] }) => {
        const list = w.__alerts as { id: string }[];
        if (m === 'checkPermissions' || m === 'requestPermissions') return { display: 'granted', camera: 'granted', photos: 'granted' };
        if (plugin !== 'BudgetNative') return m === 'getPending' ? { notifications: [] } : {};
        switch (m) {
          case 'getInstalledVersion':
            return { versionCode: 25, versionName: '5.0.0' };
          case 'captureStatus':
            return { notificationAccess: true, sms: 'granted', pending: list.length };
          case 'recentApps':
            return { apps: [{ package: 'com.example.wallet', label: 'Wallet app', time: Date.now() }] };
          case 'takeCaptures':
            return { items: list };
          case 'ackCaptures':
            w.__alerts = list.filter((a) => !o.ids?.includes(a.id));
            return {};
          case 'setCaptureSources':
            w.__sources = o;
            return {};
          case 'biometricStatus':
            return { available: false, reason: 'unavailable' };
          case 'canInstall':
            return { value: true };
          default:
            return {};
        }
      },
    };
  }, alerts);
}

test('payments found in alerts: one draft for two alerts, Add keeps the date, Dismiss', async ({ page }) => {
  await signUpAndSkipTutorial(page);
  await setUpBudget(page);
  const me = await call(page, 'GET', '/auth/me');
  const uid = me.json.user.id as number;
  const yesterday = Date.now() - 24 * 3600_000;
  await mockAndroid(page, [
    { id: 'a1', kind: 'sms', source: 'MYBANK', text: 'Your card was charged EGP 250.00 at CAFE NILE on 05/12', time: yesterday },
    { id: 'a2', kind: 'app', source: 'com.example.wallet', text: 'You sent EGP 250 to Cafe Nile', time: yesterday + 60_000 },
    { id: 'a3', kind: 'sms', source: 'MYBANK', text: 'Your OTP is 123456', time: yesterday },
    { id: 'a4', kind: 'sms', source: 'MYBANK', text: 'Your account was credited with EGP 1,000 from SARA', time: yesterday + 120_000 },
  ]);
  await page.evaluate((uid) => {
    localStorage.setItem(`bm-permissions-seen:${uid}`, '1');
    localStorage.setItem(
      `bm-capture:${uid}`,
      JSON.stringify({
        enabled: true,
        sources: [
          { id: 'sms:MyBank', kind: 'sms', match: 'MyBank', label: 'My bank', accountId: null, enabled: true },
          { id: 'app:com.example.wallet', kind: 'app', match: 'com.example.wallet', label: 'Wallet app', accountId: null, enabled: true },
        ],
      }),
    );
  }, uid);
  await page.goto('/');

  // Home says how many are waiting (the OTP is not a payment, the two alerts for the cafe are one payment).
  await page.getByRole('button', { name: /2 payments found/ }).click();
  await expect(page).toHaveURL(/\/drafts$/);
  await expect(page.getByText('CAFE NILE')).toBeVisible();
  await expect(page.getByText('My bank · Wallet app')).toBeVisible();

  // Add: the form keeps yesterday's date; saving lets the phone forget both alerts.
  const cafe = page.locator('.draft-row', { hasText: 'CAFE NILE' });
  await cafe.getByRole('button', { name: 'Add' }).click();
  const form = sheet(page, 'Add expense');
  await expect(form.getByRole('textbox', { name: /What|Description/ }).first()).toHaveValue('CAFE NILE');
  await form.getByRole('button', { name: 'Add expense' }).click();
  await expect(page.locator('.draft-row', { hasText: 'CAFE NILE' })).toHaveCount(0);
  // Yesterday as the phone sees it (the test runner may be in UTC, a day behind Cairo just after midnight).
  const yd = await page.evaluate((t) => new Date(t).toLocaleDateString('en-CA'), yesterday);
  const expenses = await call(page, 'GET', `/expenses?month=${yd.slice(0, 7)}`);
  expect(JSON.stringify(expenses.json)).toMatch(new RegExp(`"date":"${yd}"[^}]*CAFE NILE|CAFE NILE[^}]*"date":"${yd}"`));
  expect(await page.evaluate(() => (window as unknown as { __alerts: { id: string }[] }).__alerts.map((a) => a.id))).toEqual(['a4']);

  // Dismiss the money in.
  await page.locator('.draft-row', { hasText: 'SARA' }).getByRole('button', { name: 'Dismiss' }).click();
  await expect(page.getByText(/Nothing waiting/)).toBeVisible();
});
