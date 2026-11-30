import { expect, test } from '@playwright/test';
import { signUpAndSkipTutorial } from './helpers';

/**
 * 3.3.0: Dark Aero, a separate theme next to Racing Green (the default). It is saved on the account, always dark,
 * hides the light/dark and accent pickers while on, and switching back brings Racing Green and the account's
 * accent back exactly as they were.
 */
test.describe('3.3.0: Dark Aero theme', () => {
  test('switch to Dark Aero and back in Settings', async ({ page }) => {
    await signUpAndSkipTutorial(page);
    await page.goto('/settings');
    const html = page.locator('html');
    const meta = page.locator('meta[name="theme-color"]');

    // Racing Green by default, with a Mauve accent picked first
    await expect(page.getByRole('tab', { name: 'Racing Green' })).toHaveAttribute('aria-selected', 'true');
    await expect(html).not.toHaveAttribute('data-look', /.*/);
    await page.getByRole('button', { name: 'Mauve' }).click();
    await expect(html).toHaveAttribute('data-accent', 'mauve');
    await expect(meta).toHaveAttribute('content', '#09110d');

    // Dark Aero: own palette, always dark, accents and light mode hidden
    await page.getByRole('tab', { name: 'Dark Aero' }).click();
    await expect(html).toHaveAttribute('data-look', 'dark-aero');
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(html).not.toHaveAttribute('data-accent', /.*/);
    await expect(meta).toHaveAttribute('content', '#0a1418');
    await expect(page.getByText('Accent colour', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('tab', { name: 'Light' })).toHaveCount(0);
    await expect(page.getByText(/Dark Aero has its own blue-teal colours/)).toBeVisible();
    // The page colour is on <html>; the body is see-through so the fixed glow sits behind the glass (3.3.1)
    const bg = await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
    expect(bg).toBe('rgb(10, 20, 24)');
    // Cards are tinted glass: a teal sheen over a see-through tint, a pale edge
    const card = await page.evaluate(() => getComputedStyle(document.querySelector('.card')!).backgroundImage);
    expect(card).toContain('linear-gradient');

    // It lives on the account: still Dark Aero with this device's copy forgotten
    await page.evaluate(() => localStorage.removeItem('sb-look'));
    await page.reload();
    await expect(page.getByRole('tab', { name: 'Dark Aero' })).toHaveAttribute('aria-selected', 'true');
    await expect(html).toHaveAttribute('data-look', 'dark-aero');

    // Back to Racing Green: the Mauve accent and the pickers come back
    await page.getByRole('tab', { name: 'Racing Green' }).click();
    await expect(html).not.toHaveAttribute('data-look', /.*/);
    await expect(html).toHaveAttribute('data-accent', 'mauve');
    await expect(meta).toHaveAttribute('content', '#09110d');
    await expect(page.getByText('Accent colour', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('tab', { name: 'Racing Green' })).toHaveAttribute('aria-selected', 'true');
    await expect(html).not.toHaveAttribute('data-look', /.*/);
  });
});
