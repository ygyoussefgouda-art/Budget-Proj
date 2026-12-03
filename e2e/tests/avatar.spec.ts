import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { sheet, signUpAndSkipTutorial } from './helpers';

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');

test('3.11 profile picture: choose, frame, save, then remove', async ({ page }) => {
  await signUpAndSkipTutorial(page);
  await page.goto('/settings');
  const card = page.getByRole('region', { name: 'Account' });
  await expect(card.locator('.identity-avatar img')).toHaveCount(0); // the initial at first

  await page.getByRole('button', { name: 'Add a profile picture' }).click();
  const s = sheet(page, 'Profile picture');
  await expect(s.getByText('Your friends and the people in your groups see it. Nobody else can.')).toBeVisible();
  await s.locator('input[type=file]').setInputFiles(path.join(fixtures, 'receipt.png'));

  // The frame: the slider zooms, the arrow keys move it
  const frame = s.getByRole('application');
  await expect(frame).toBeVisible();
  await s.getByRole('slider', { name: 'Zoom' }).fill('2');
  await frame.focus();
  await page.keyboard.press('ArrowLeft');
  await s.getByRole('button', { name: 'Save picture' }).click();
  await expect(s).toHaveCount(0);
  await expect(page.getByText('Profile picture saved.')).toBeVisible();

  // The circle now shows the saved photo, a small square
  const img = card.locator('.identity-avatar img');
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(384);

  // Remove: back to the initial
  await page.getByRole('button', { name: 'Change profile picture' }).click();
  await sheet(page, 'Profile picture').getByRole('button', { name: 'Remove picture' }).click();
  await expect(page.getByText('Profile picture removed.')).toBeVisible();
  await expect(card.locator('.identity-avatar img')).toHaveCount(0);
});
