import { expect, test } from '@playwright/test';
import { signUpAndSkipTutorial } from './helpers';

/**
 * 3.3.0: Dark Aero, a theme next to Racing Green (the default). It is saved on the account, always dark (the
 * light/dark picker is hidden while it's on), and switching back brings Racing Green back exactly as it was.
 * 3.3.1: Vista Aero glass (the page colour is on <html>, cards are glass). 3.4.0: themes are picked from swatches.
 */
test.describe('3.3.0: Dark Aero theme', () => {
  test('switch to Dark Aero and back in Settings', async ({ page }) => {
    await signUpAndSkipTutorial(page);
    await page.goto('/settings');
    const html = page.locator('html');
    const meta = page.locator('meta[name="theme-color"]');
    const picker = page.getByRole('group', { name: 'Theme' });

    // Racing Green by default
    await expect(picker.getByRole('button', { name: 'Racing Green' })).toHaveAttribute('aria-pressed', 'true');
    await expect(html).not.toHaveAttribute('data-look', /.*/);
    await expect(meta).toHaveAttribute('content', '#09110d');

    // Dark Aero: own palette, always dark, light mode hidden
    await picker.getByRole('button', { name: 'Dark Aero' }).click();
    await expect(html).toHaveAttribute('data-look', 'dark-aero');
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(meta).toHaveAttribute('content', '#0a1418');
    await expect(page.getByRole('tab', { name: 'Light' })).toHaveCount(0);
    await expect(page.getByText(/Dark Aero is always dark/)).toBeVisible();
    // The page colour is on <html>; the body is see-through so the fixed glow sits behind the glass (3.3.1)
    const bg = await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
    expect(bg).toBe('rgb(10, 20, 24)');
    // Cards are tinted glass: a glint and sheen over a see-through tint
    const card = await page.evaluate(() => getComputedStyle(document.querySelector('.card')!).backgroundImage);
    expect(card).toContain('linear-gradient');

    // It lives on the account: still Dark Aero with this device's copy forgotten
    await page.evaluate(() => localStorage.removeItem('sb-look'));
    await page.reload();
    await expect(picker.getByRole('button', { name: 'Dark Aero' })).toHaveAttribute('aria-pressed', 'true');
    await expect(html).toHaveAttribute('data-look', 'dark-aero');

    // Back to Racing Green: light mode comes back
    await picker.getByRole('button', { name: 'Racing Green' }).click();
    await expect(html).not.toHaveAttribute('data-look', /.*/);
    await expect(meta).toHaveAttribute('content', '#09110d');
    await expect(page.getByRole('tab', { name: 'Light' })).toBeVisible();
    await page.reload();
    await expect(picker.getByRole('button', { name: 'Racing Green' })).toHaveAttribute('aria-pressed', 'true');
    await expect(html).not.toHaveAttribute('data-look', /.*/);
  });
});
