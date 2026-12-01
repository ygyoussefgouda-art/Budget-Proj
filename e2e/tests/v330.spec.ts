import { expect, test } from '@playwright/test';
import { signUpAndSkipTutorial } from './helpers';

/**
 * 3.3.0: Dark Aero, a theme next to Racing Green (the default), saved on the account. 3.4.0: themes are picked from
 * swatches. 3.5.0 (owner's choices): Dark Aero is always dark with "Nebula" glass (a fixed space backdrop behind clear
 * black glass with neon-cyan edges); Frutiger Aero is its own theme, always light (sky backdrop, white glass, glossy
 * blue gel buttons).
 */
test.describe('3.3.0 / 3.5.0: Dark Aero and Frutiger Aero', () => {
  test('switch to Dark Aero, then Frutiger Aero, then back in Settings', async ({ page }) => {
    await signUpAndSkipTutorial(page);
    await page.goto('/settings/look');
    const html = page.locator('html');
    const meta = page.locator('meta[name="theme-color"]');
    const picker = page.getByRole('group', { name: 'Theme' });

    // Racing Green by default
    await expect(picker.getByRole('button', { name: 'Racing Green' })).toHaveAttribute('aria-pressed', 'true');
    await expect(html).not.toHaveAttribute('data-look', /.*/);
    await expect(meta).toHaveAttribute('content', '#09110d');

    // Dark Aero: always dark, Nebula glass (stars and a planet edge in a fixed backdrop), cyan-edged glass panes
    await picker.getByRole('button', { name: 'Dark Aero' }).click();
    await expect(html).toHaveAttribute('data-look', 'dark-aero');
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(meta).toHaveAttribute('content', '#02060a');
    await expect(page.getByRole('tab', { name: 'Light' })).toHaveCount(0);
    await expect(page.getByText(/Dark Aero is always dark/)).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe('rgb(2, 6, 10)');
    expect(await page.evaluate(() => getComputedStyle(document.body, '::before').backgroundImage)).toContain('radial-gradient');
    // Glass cards shaped like puffy pebbles (3.5.0): very round, light top-left and shade bottom-right, no rim
    const card = await page.evaluate(() => { const s = getComputedStyle(document.querySelector('.card')!); return { image: s.backgroundImage, radius: s.borderTopLeftRadius, shadow: s.boxShadow }; });
    expect(card.image).toContain('linear-gradient');
    expect(card.radius).toBe('48px');
    expect(card.shadow).toContain('inset');
    // The Aero themes' own fonts (free look-alikes of Cambria and Corbel)
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('h1')!).fontFamily)).toContain('Noto Serif');

    // It lives on the account: still Dark Aero with this device's copy forgotten
    await page.evaluate(() => localStorage.removeItem('sb-look'));
    await page.reload();
    await expect(picker.getByRole('button', { name: 'Dark Aero' })).toHaveAttribute('aria-pressed', 'true');
    await expect(html).toHaveAttribute('data-look', 'dark-aero');

    // Frutiger Aero: its own theme, always light even though this device is set to dark
    await picker.getByRole('button', { name: 'Frutiger Aero' }).click();
    await expect(html).toHaveAttribute('data-look', 'frutiger-aero');
    await expect(html).toHaveAttribute('data-theme', 'light');
    await expect(meta).toHaveAttribute('content', '#9ed9f3');
    await expect(page.getByText(/Frutiger Aero is always light/)).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Dark', exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.body, '::before').backgroundImage)).toContain('rgb(158, 217, 243)');
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.tab-add')!).backgroundImage)).toContain('rgb(7, 85, 150)'); // the gel's midline

    // Gel orbs on Home's quick actions in the Aero themes
    await page.goto('/');
    await expect(page.locator('.qa-icon').first()).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.qa-icon')!).backgroundImage)).toContain('linear-gradient');

    // Back to Racing Green: light/dark comes back
    await page.goto('/settings/look');
    await picker.getByRole('button', { name: 'Racing Green' }).click();
    await expect(html).not.toHaveAttribute('data-look', /.*/);
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(meta).toHaveAttribute('content', '#09110d');
    await expect(page.getByRole('tab', { name: 'Light' })).toBeVisible();
    await page.reload();
    await expect(picker.getByRole('button', { name: 'Racing Green' })).toHaveAttribute('aria-pressed', 'true');
  });
});
