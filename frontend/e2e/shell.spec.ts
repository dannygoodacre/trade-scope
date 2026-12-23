import { expect, expectAccessible, test } from './support.ts';

test('FAT1: nav links never reload the page', async ({ page }) => {
  await page.goto('/trades');
  // A new document would start without it.
  await page.evaluate(() => Object.assign(window, { sameDocument: true }));

  for (const name of ['New trade', 'Trades']) {
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true }).click();
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  }
  expect(await page.evaluate(() => 'sameDocument' in window)).toBe(true);
});

test('FAT1, FI8: opening an unknown path shows an accessible not-found page', async ({ page }) => {
  await page.goto('/nope');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await expectAccessible(page);
});
