import { test, expect } from './test.mjs';

test('HEIC MP4 links select the existing converter and keep controls consistent', async ({ page }) => {
  await page.route('https://**/*', route => route.abort());
  await page.goto('/index.html?format=mp4#heic');
  await expect(page.locator('input[value="video/mp4"]')).toBeChecked();
  await expect(page.locator('#mp4ModeSelect')).toBeVisible();
  await page.locator('input[value="image/gif"]').check();
  await expect(page.locator('#gifDelayLabel')).toBeVisible();
  await page.locator('[data-heic-mp4]').last().click();
  await expect(page.locator('#gifDelayLabel')).toBeHidden();
  await expect(page.locator('#qualityRange')).toBeEnabled();
  await expect(page.locator('#mp4DurationInput')).toHaveValue('3');
  await page.locator('input[value="image/jpeg"]').check();
  await expect(page.locator('#mp4ModeSelect')).toBeHidden();
  await page.goto('/video.html');
  await expect(page.getByRole('link', { name: 'convert HEIC to MP4', exact: true })).toHaveAttribute('href', '/?format=mp4#heic');
});

test('unsupported browsers explain why MP4 creation is unavailable', async ({ page }) => {
  await page.route('https://**/*', route => route.abort());
  await page.addInitScript(() => { window.VideoEncoder = undefined; });
  await page.goto('/index.html?format=mp4#heic');
  await expect(page.locator('#mp4Support')).toContainText('unavailable in this browser');
  await expect(page.locator('input[value="image/jpeg"]')).toBeChecked();
});
