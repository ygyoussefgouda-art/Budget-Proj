import { expect, test, type Page } from '@playwright/test';
import { setUpBudget, sheet, signUpAndSkipTutorial, tab } from './helpers';

/**
 * 5.6.0 (owner picked "Quick add + typed entry", and "the widgets should change according to the theme"):
 * typed entry in Add expense, and the Android side (mocked): the Quick Settings tile, the "Add expense"
 * notification and the widgets' theme colours.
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

test('typed entry fills amount, what for, the day and the category', async ({ page }) => {
  await signUpAndSkipTutorial(page);
  await setUpBudget(page); // categories Food and Uni
  const yesterday = await page.evaluate(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return d.toLocaleDateString('en-CA');
  });

  await tab(page, 'Expenses').click();
  await page.getByRole('button', { name: 'Add an expense' }).click();
  let f = sheet(page, 'Add expense');
  // 5.6.1: Type it gets the focus, not Amount, and shows what it understood.
  await expect(f.getByLabel('Type it')).toBeFocused();
  await page.keyboard.type('85 Koshary yesterday');
  await expect(f.getByLabel('Amount')).toHaveValue('85');
  await expect(f.getByLabel(/What for/)).toHaveValue('Koshary');
  const got = f.locator('.quick-got');
  await expect(got).toContainText('Got it:');
  await expect(got).toContainText('Koshary');
  await expect(got).toContainText('Yesterday');
  // The clear button empties the box and what it filled in.
  await f.getByRole('button', { name: 'Clear what you typed' }).click();
  await expect(f.getByLabel('Type it')).toHaveValue('');
  await expect(f.getByLabel('Amount')).toHaveValue('');
  await expect(got).toHaveCount(0);
  await f.getByLabel('Type it').fill('85 Koshary yesterday');
  await f.getByLabel('Category').selectOption({ label: 'Food' });
  await f.getByRole('button', { name: 'Add expense' }).click();
  await expect(f).toHaveCount(0);
  const list = await call(page, 'GET', `/expenses?from=${yesterday}&to=${yesterday}`);
  const saved = list.json.items as { description: string; amount: number; date: string }[];
  expect(saved.find((e) => e.description === 'Koshary')).toMatchObject({ amount: 8_500, date: yesterday });

  // A category named in the text is picked, and "what for" stays empty.
  await page.getByRole('button', { name: 'Add an expense' }).click();
  f = sheet(page, 'Add expense');
  await f.getByLabel('Type it').fill('120 uni');
  await expect(f.getByLabel('Amount')).toHaveValue('120');
  await expect(f.getByLabel('Category').locator('option:checked')).toHaveText('Uni');
  await expect(f.getByLabel(/What for/)).toHaveValue('');
  // An amount typed in the Amount field stays when the box has no number.
  await f.getByLabel('Type it').fill('');
  await f.getByLabel('Amount').fill('33');
  await f.getByLabel('Type it').fill('notebook');
  await expect(f.getByLabel('Amount')).toHaveValue('33');
  await f.getByLabel('Category').selectOption({ label: 'Uni' });
  await f.getByRole('button', { name: 'Add expense' }).click();
  await expect(f).toHaveCount(0);

  // Next time, the same words go to the category they were filed under.
  await page.getByRole('button', { name: 'Add an expense' }).click();
  f = sheet(page, 'Add expense');
  await f.getByLabel('Category').selectOption({ label: 'Food' });
  await f.getByLabel('Type it').fill('15 notebook');
  await expect(f.getByLabel('Category').locator('option:checked')).toHaveText('Uni');
});

/** A fake Android 5.6.0 app that records what the web app asks of it. */
async function mockAndroid(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    const calls: { m: string; o: unknown }[] = [];
    w.__calls = calls;
    const method = (name: string) => ({ name, rtype: 'promise' });
    const listen = [{ name: 'addListener', rtype: 'callback' }, method('removeListener')];
    const names: Record<string, string[]> = {
      BudgetNative: ['getInstalledVersion', 'cleanup', 'captureStatus', 'setCaptureSources', 'takeCaptures', 'updateWidget', 'setAppIcon', 'canInstall', 'biometricStatus', 'openAppSettings', 'setQuickAddNotice', 'requestAddTile'],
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
        switch (m) {
          case 'getInstalledVersion':
            return { versionCode: 31, versionName: '5.6.0' };
          case 'captureStatus':
            return { notificationAccess: false, sms: 'prompt', pending: 0 };
          case 'takeCaptures':
            return { items: [] };
          case 'setQuickAddNotice':
            return { shown: !!(o as { on: boolean }).on };
          case 'requestAddTile':
            return { result: 'added' };
          case 'biometricStatus':
            return { available: false, reason: 'unavailable' };
          case 'canInstall':
            return { value: true };
          default:
            return {};
        }
      },
    };
  });
}

type Call = { m: string; o: Record<string, unknown> };
const calls = (page: Page) => page.evaluate(() => (window as unknown as { __calls: Call[] }).__calls);
const lastWidget = async (page: Page) => (await calls(page)).filter((c) => c.m === 'updateWidget').at(-1)?.o;

test('Android: widgets get the theme colours, the tile and the Add expense notification', async ({ page }) => {
  await signUpAndSkipTutorial(page);
  await setUpBudget(page);
  const me = await call(page, 'GET', '/auth/me');
  const uid = me.json.user.id as number;
  await mockAndroid(page);
  await page.evaluate((uid) => localStorage.setItem(`bm-permissions-seen:${uid}`, '1'), uid);
  await page.goto('/');

  // The widgets get ten colours for dark and for light: Racing Green's dark card first.
  await expect.poll(async () => (await lastWidget(page))?.wDark).toMatch(/^#121c17(,#[0-9a-f]{6}){9}$/);
  const first = await lastWidget(page);
  expect(first?.wLight).toMatch(/^#ffffff(,#[0-9a-f]{6}){9}$/);
  expect(first?.wMode).toBe('system');
  await expect(page.locator('html')).toHaveAttribute('data-theme', /dark|light/); // reading both palettes put it back

  // A new theme repaints them (Saffron's dark card).
  await call(page, 'PUT', '/settings', { theme: 'saffron' });
  await page.reload();
  await expect.poll(async () => (await lastWidget(page))?.wDark).toMatch(/^#1c1208,/);

  // Settings → Reminders: the notification and the tile.
  await page.goto('/settings/reminders');
  await expect(page.getByText('Add from anywhere')).toBeVisible();
  await page.getByLabel('Keep an Add expense button in your notifications').check();
  await expect.poll(async () => (await calls(page)).filter((c) => c.m === 'setQuickAddNotice').at(-1)?.o).toMatchObject({ on: true, action: 'Add expense' });
  await expect(page.getByLabel('Keep an Add expense button in your notifications')).toBeChecked();
  await page.getByRole('button', { name: 'Add a Quick Settings tile' }).click();
  await expect(page.getByText('Added. Pull down from the top of the screen to find it.')).toBeVisible();

  // It comes back on the next start, and turning it off says so to the phone.
  await page.reload();
  await expect.poll(async () => (await calls(page)).some((c) => c.m === 'setQuickAddNotice' && c.o.on === true)).toBe(true);
  await page.getByLabel('Keep an Add expense button in your notifications').uncheck();
  await expect.poll(async () => (await calls(page)).filter((c) => c.m === 'setQuickAddNotice').at(-1)?.o).toMatchObject({ on: false });
});
