import { expect, test } from '@playwright/test';
import { signUpAndSkipTutorial } from './helpers';

/**
 * 3.1.0: home-screen widgets. The widgets themselves are native Android (checked on a phone); in the
 * browser, What's new lists them and the Android-only "Show amounts on widgets" switch stays hidden.
 */
test.describe('3.1.0: widgets', () => {
  test("What's new lists the widgets; the widget switch is Android-only", async ({ page }) => {
    await signUpAndSkipTutorial(page);
    await page.goto('/whats-new');
    // Since 3.2.0, 3.1.0 is folded under "Earlier versions"
    await page.getByText('Earlier versions').click();
    await expect(page.getByText('3.1.0').first()).toBeVisible();
    await expect(page.getByText(/Home-screen widgets \(Android app\)/)).toBeVisible();

    await page.goto('/settings/account');
    await expect(page.getByRole('switch', { name: /^App lock/ })).toBeVisible();
    await expect(page.getByText('Show amounts on home-screen widgets')).toHaveCount(0);
  });
});
