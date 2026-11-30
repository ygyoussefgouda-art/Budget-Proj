import { expect, test } from '@playwright/test';
import { signUpAndSkipTutorial } from './helpers';

/**
 * 3.3.0: Dark Aero, a theme next to Racing Green (the default), saved on the account. 3.4.0: themes are picked from
 * swatches. 3.4.1 redesign: dark = Ultra Dark (black glass, neon-cyan edges), light = Frutiger Aero (sky, white glass,
 * glossy blue gel buttons).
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

    // Dark Aero, dark = Ultra Dark (3.4.1): black glass with neon-cyan edges over a fixed backdrop
    await picker.getByRole('button', { name: 'Dark Aero' }).click();
    await expect(html).toHaveAttribute('data-look', 'dark-aero');
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(meta).toHaveAttribute('content', '#04090c');
    // The page colour is on <html>; the body is see-through so the backdrop sits behind the glass
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe('rgb(4, 9, 12)');
    expect(await page.evaluate(() => getComputedStyle(document.body, '::before').backgroundImage)).toContain('radial-gradient');
    // Cards are glass with a cyan edge
    const card = await page.evaluate(() => { const s = getComputedStyle(document.querySelector('.card')!); return { image: s.backgroundImage, edge: s.borderTopColor }; });
    expect(card.image).toContain('linear-gradient');
    expect(card.edge).toBe('rgba(70, 215, 255, 0.58)');

    // Dark Aero, light = Frutiger Aero (3.4.1): sky backdrop, white glass, glossy blue gel buttons
    await page.getByRole('tab', { name: 'Light' }).click();
    await expect(html).toHaveAttribute('data-theme', 'light');
    await expect(meta).toHaveAttribute('content', '#9ed9f3');
    expect(await page.evaluate(() => getComputedStyle(document.body, '::before').backgroundImage)).toContain('rgb(158, 217, 243)');
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.tab-add')!).backgroundImage)).toContain('rgb(7, 85, 150)'); // the gel's midline
    await page.getByRole('tab', { name: 'Dark', exact: true }).click();

    // It lives on the account: still Dark Aero with this device's copy forgotten
    await page.evaluate(() => localStorage.removeItem('sb-look'));
    await page.reload();
    await expect(picker.getByRole('button', { name: 'Dark Aero' })).toHaveAttribute('aria-pressed', 'true');
    await expect(html).toHaveAttribute('data-look', 'dark-aero');

    // Back to Racing Green
    await picker.getByRole('button', { name: 'Racing Green' }).click();
    await expect(html).not.toHaveAttribute('data-look', /.*/);
    await expect(meta).toHaveAttribute('content', '#09110d');
    await page.reload();
    await expect(picker.getByRole('button', { name: 'Racing Green' })).toHaveAttribute('aria-pressed', 'true');
    await expect(html).not.toHaveAttribute('data-look', /.*/);
  });
});
