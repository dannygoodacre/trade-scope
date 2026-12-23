import type { Page } from '@playwright/test';
import { expect, expectAccessible, test } from './support.ts';

const FORM_CODE = '**/NewTradeForm*';

const field = (page: Page, name: string) => page.getByRole('group', { name, exact: true });
/** The first part of a date or time, where typing starts. */
const start = (page: Page, name: string) => field(page, name).getByRole('spinbutton').first();

test('FAT9, FI8: the form opens from the "New trade" button, and is accessible with its popups open', async ({
  page,
}) => {
  await page.goto('/trades');
  await page.getByRole('link', { name: 'New trade' }).click();
  await expect(page).toHaveURL('/trades/new');
  await expect(page.getByRole('textbox', { name: 'Symbol' })).toBeVisible();
  await expectAccessible(page);

  const sector = page.getByRole('combobox', { name: 'Sector' });
  await sector.focus();
  // The select adds its options just after it gets focus, and a script can type before that.
  await expect(page.getByRole('option', { includeHidden: true })).toHaveCount(12);
  await page.keyboard.type('fin');
  await expect(sector).toHaveText('Financials');

  await sector.click();
  await expect(page.getByRole('listbox')).toBeVisible();
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toBeHidden();

  await page.getByRole('button', { name: /^Calendar/ }).click();
  await expect(page.getByRole('grid')).toBeVisible();
  await expectAccessible(page);
});

test('FAT9: typing in the middle of the symbol keeps the cursor there', async ({ page }) => {
  await page.goto('/trades/new');
  const symbol = page.getByRole('textbox', { name: 'Symbol' });
  await symbol.pressSequentially('gl');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('o og');
  await expect(symbol).toHaveValue('GOOGL');
});

for (const locale of ['en-US', 'en-GB']) {
  test.describe(`under ${locale}`, () => {
    test.use({ locale });

    test('FI6: dates are typed as day, month, year, and times are 24-hour', async ({ page }) => {
      await page.clock.setFixedTime('2025-07-10T12:00:00');
      await page.goto('/trades/new');
      await start(page, 'Date').click();
      await page.keyboard.type('03072025');
      await expect(field(page, 'Date')).toContainText('03/07/2025');
      // The value, not only the text: the calendar opens on it, with the week starting on Monday.
      await page.getByRole('button', { name: /^Calendar/ }).click();
      await expect(page.getByRole('button', { name: /Thursday,? 3 July 2025/ })).toBeFocused();
      await expect(page.getByRole('grid').locator('th').first()).toHaveText('M');
      await expect(page.getByRole('button', { name: /11 July 2025/ })).toBeDisabled();
      await page.keyboard.press('Escape');

      // The news date starts as the trade date, and a later time leaves one the user typed alone.
      await start(page, 'Time News time').click();
      await page.keyboard.type('1605');
      await expect(field(page, 'Time News time')).toContainText('16:05');
      await expect(field(page, 'Date News time')).toContainText('03/07/2025');
      await start(page, 'Date News time').click();
      await page.keyboard.type('02072025');
      await start(page, 'Time News time').click();
      await page.keyboard.type('0004');
      await expect(field(page, 'Time News time')).toContainText('00:04');
      await expect(field(page, 'Date News time')).toContainText('02/07/2025');
    });
  });
}

test('FI7: the form shows that it is loading, and a failed load keeps the shell and can be retried', async ({
  page,
}) => {
  let fail = () => {};
  const failed = new Promise<void>((resolve) => (fail = resolve));
  await page.route(FORM_CODE, async (route) => {
    await failed;
    await route.abort();
  });
  await page.goto('/trades');
  await page.getByRole('link', { name: 'New trade' }).click();
  await expect(page.getByRole('status')).toHaveText('Loading…');
  fail();
  await expect(page.getByRole('alert')).toContainText("Couldn't open the form");
  await expect(page.getByRole('link', { name: 'Trades' })).toBeVisible();
  await expectAccessible(page);

  await page.unroute(FORM_CODE);
  await page.getByRole('button', { name: 'Reload page' }).click();
  await expect(page.getByRole('textbox', { name: 'Symbol' })).toBeVisible();
});

test('the form fits a 320 px screen without scrolling sideways', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/trades/new');
  await expect(page.getByRole('textbox', { name: 'Symbol' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
