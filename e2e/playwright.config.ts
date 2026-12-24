import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const server = path.join(here, '..', 'server');
// E2E_PORT lets two halves run side by side (--shard=1/2 and 2/2), each with its own server and database.
const PORT = Number(process.env.E2E_PORT || 3100);

/**
 * End-to-end tests: a real browser drives the real app (built web app + API)
 * on a brand-new in-memory Postgres (PGlite), so every run starts empty.
 * Build the web app first: `cd web && npm run build`.
 */
export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'report' }]],
  outputDir: 'results',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'en-US',
    // 5.0.5: dark/light follows the phone by default, so the tests run on a phone set to dark.
    colorScheme: 'dark',
    // E2E_TZ lets a run put the phone a day ahead of the server (e.g. Pacific/Kiritimati), like Cairo just after midnight.
    timezoneId: process.env.E2E_TZ || 'Africa/Cairo',
    // The phone profile is Android, so the "download the app?" question would come before every sign-in.
    // Answer it up front; tests/android.spec.ts clears this to test the question itself.
    storageState: { cookies: [], origins: [{ origin: `http://localhost:${PORT}`, localStorage: [{ name: 'masrofy.appOffer', value: 'web' }] }] },
  },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `node ${JSON.stringify(path.join(server, 'node_modules', 'tsx', 'dist', 'cli.mjs'))} src/index.ts`,
    cwd: server,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      PORT: String(PORT),
      DB_DRIVER: 'pglite', // in-memory database, empty on every run
      PGLITE_DIR: '',
      PUBLIC_DIR: path.join(here, '..', 'web', 'dist'),
      ALLOW_SIGNUP: 'true',
      // Built-in "owner" account (always an admin) for the admin-page tests. Test-only password.
      APP_PASSWORD: 'e2e-owner-pass-123',
      // Emails ("Forgot password?" codes) are written here instead of being sent; tests read them.
      MAIL_OUTBOX_DIR: path.join(here, 'mail-outbox'),
      // A fake Android release (latest.json + tiny APK) for the download tests.
      DOWNLOADS_DIR: path.join(here, 'fixtures', 'downloads'),
      // Tests build their own categories from an empty account; tests/onboarding.spec.ts covers the picker.
      STARTER_CATEGORIES: 'false',
      LOGIN_RATE_LIMIT: '1000',
      SIGNUP_RATE_LIMIT: '1000',
      // Every test comes from one address; 3.0.0's screens make more requests (inbox, forecast, friends), so a
      // fast CI run hit the 1500-per-5-minutes network limit and later tests saw "Too many requests".
      API_RATE_LIMIT: '20000',
    },
  },
});
