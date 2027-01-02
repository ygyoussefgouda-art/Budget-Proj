import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test, type Page } from '@playwright/test';
import { setUpBudget, sheet, signUpAndSkipTutorial, tab } from './helpers';

/** 6.2.0: the app opens without the server, every time; and the first day's income isn't counted twice. */

const settled = async (page: Page) => {
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller);
  await page.waitForTimeout(1500); // the saved copy is written about a second after changes
};

test('offline, the app opens with its data again and again, not only the first time', async ({ page, context }) => {
  await signUpAndSkipTutorial(page);
  await setUpBudget(page);
  await settled(page);
  await context.setOffline(true);
  for (let i = 0; i < 3; i++) {
    await page.goto('/');
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await expect(page.getByText(/Showing data from/)).toBeVisible();
    await expect(page.locator('.tide')).toBeVisible();
    await page.waitForTimeout(2000); // long enough for the failed check to be saved over the good copy
  }
  await context.setOffline(false);
});

test.describe('the server is down or the signal too weak', () => {
  let mode: 'ok' | 'down' | 'hang' = 'ok';
  let server: http.Server;
  let base = '';

  // A stand-in for nginx in front of the app: it can pass requests on, answer 502, or never answer.
  test.beforeEach(async ({ page, baseURL }) => {
    mode = 'ok';
    const app = new URL(baseURL!);
    server = http.createServer((req, res) => {
      if (mode === 'hang') return;
      if (mode === 'down') return void res.writeHead(502, { 'Content-Type': 'text/html' }).end('<h1>502 Bad Gateway</h1>');
      const to = http.request({ host: app.hostname, port: app.port, path: req.url, method: req.method, headers: req.headers }, (r) => {
        res.writeHead(r.statusCode!, r.headers);
        r.pipe(res);
      });
      to.on('error', () => res.destroy());
      req.pipe(to);
    });
    await new Promise<void>((done) => server.listen(0, done));
    base = `http://localhost:${(server.address() as AddressInfo).port}`;
    await page.addInitScript(() => localStorage.setItem('masrofy.appOffer', 'web'));
    // The helpers open "/" on the app itself: send that to the stand-in
    const goto = page.goto.bind(page);
    page.goto = ((url: string, o?: object) => goto(new URL(url, base).href, o)) as typeof page.goto;
  });
  test.afterEach(async () => {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  });

  for (const how of ['down', 'hang'] as const) {
    test(how === 'down' ? 'an error page from the server never replaces the app; an expense waits and is sent' : 'a connection that never answers: the saved app opens after a few seconds', async ({ page }) => {
      await signUpAndSkipTutorial(page);
      await setUpBudget(page);
      await settled(page);
      test.setTimeout(150_000);
      if (how === 'down') await page.waitForTimeout(31_000); // numbers under 30 seconds old are not asked for again
      mode = how;
      await page.goto('/');
      await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
      await expect(page.locator('.tide')).toBeVisible();
      if (how === 'hang') return;

      await expect(page.getByText(/Can't reach the server right now/)).toBeVisible({ timeout: 20_000 });
      await page.getByRole('button', { name: 'New expense' }).click();
      const f = sheet(page, 'Add expense');
      await f.getByLabel('Amount').fill('35');
      await f.getByLabel(/What for/).fill('Juice');
      await f.getByRole('button', { name: 'Add expense' }).click();
      await expect(f).toHaveCount(0);
      mode = 'ok';
      await expect(page.getByText(/Can't reach the server right now/)).toHaveCount(0, { timeout: 30_000 });
      await page.reload();
      await tab(page, 'Expenses').click();
      await expect(page.locator('.list-item', { hasText: 'Juice' })).toHaveCount(1, { timeout: 40_000 });
    });
  }
});
