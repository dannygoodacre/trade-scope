import type { Page } from '@playwright/test';
import { validTrade } from '@trade-scope/shared/fixtures';
import { createTrade, expect, expectAccessible, test } from './support.ts';

const detailsToggle = (page: Page) => page.getByRole('button', { name: 'Details of AAPL, 3 Jul 2025' });

/** For tests that measure: text changes width when its font arrives. Call it once the text is showing. */
const fontsLoaded = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
  });

test('FI2, FI8: a trade created through the API shows in the list, with its executions', async ({ page, request }) => {
  await createTrade(request, validTrade);

  await page.goto('/');
  const row = page.getByRole('row').filter({ hasText: 'AAPL' });
  await expect(row).toContainText('+25.00');

  await row.click();
  const executions = page.getByRole('table', { name: /^Executions of AAPL/ });
  await expect(executions.getByRole('row')).toHaveText([/Time.*Filled/, /BUY1\.50100100$/, /SELL1\.75100100$/]);

  await expectAccessible(page);
});

test('FI3, FAT3: reload, back and forward keep the page and its size', async ({ page, request }) => {
  await createTrade(request, { ...validTrade, symbol: 'OLDEST' });
  for (let i = 0; i < 10; i++) await createTrade(request, validTrade);
  const oldest = page.getByRole('cell', { name: 'OLDEST', exact: true });
  const expectPage = async (number: number) => {
    await expect(page).toHaveURL(`/trades?page=${number}&limit=10`);
    await expect(page.getByText(`Page ${number} of 2`)).toBeVisible();
    await expect(oldest).toHaveCount(number === 2 ? 1 : 0);
  };

  await page.goto('/trades?page=1&limit=10');
  await expectPage(1);
  await page.getByRole('link', { name: 'Next' }).click();
  await expectPage(2);
  await page.reload();
  await expectPage(2);
  await page.goBack();
  await expectPage(1);
  await page.goForward();
  await expectPage(2);
});

test("FAT5: clicking a row opens it, but dragging to select its text doesn't", async ({ page, request }) => {
  await createTrade(request, validTrade);
  await page.goto('/trades');
  const sector = page.getByRole('cell', { name: 'Information Technology', exact: true });
  await expect(sector).toBeVisible();
  await fontsLoaded(page);
  const box = await sector.boundingBox();
  if (!box) throw new Error('the sector cell has no box');
  const y = box.y + box.height / 2;

  await page.mouse.move(box.x + box.width - 1, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 1, y, { steps: 5 });
  await page.mouse.up();
  expect(await page.evaluate(() => getSelection()?.toString())).toContain('Information Technology');
  await expect(detailsToggle(page)).toHaveAttribute('aria-expanded', 'false');

  // Not on the selected text: the browser deselects that only after the click, so it wouldn't open the row.
  await page.getByRole('cell', { name: 'AAPL', exact: true }).click();
  await expect(detailsToggle(page)).toHaveAttribute('aria-expanded', 'true');
});

test("FAT5, FI8: a row's toggle works by keyboard", async ({ page, request }) => {
  await createTrade(request, validTrade);
  await page.goto('/trades');
  await page.getByRole('region', { name: 'Trades table' }).focus();
  await page.keyboard.press('Tab');
  await expect(detailsToggle(page)).toBeFocused();

  const executions = page.getByRole('table', { name: /^Executions of AAPL/ });
  await page.keyboard.press('Enter');
  await expect(executions).toBeVisible();
  await page.keyboard.press('Space');
  await expect(executions).toBeHidden();
});

test('FI8: at 320 px only the table scrolls sideways, and by keyboard', async ({ page, request }) => {
  await createTrade(request, { ...validTrade, news: 'x'.repeat(2000), newsTime: '2025-07-03T09:00:00+00:00' });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/trades');
  const table = page.getByRole('region', { name: 'Trades table' });
  await expect(table).toBeVisible();
  await fontsLoaded(page);
  const pageWidth = () => page.evaluate(() => document.documentElement.scrollWidth);
  const tableWidth = () => table.evaluate((element) => element.scrollWidth);
  expect(await pageWidth()).toBe(320);
  const closedWidth = await tableWidth();

  await detailsToggle(page).click();
  await expect(page.getByText(/^x+$/)).toBeVisible();
  expect(await pageWidth()).toBe(320);
  // Text that didn't wrap would widen the table's scroll area, not the page.
  expect(await tableWidth()).toBe(closedWidth);

  await page.getByRole('link', { name: 'Next' }).focus();
  await page.keyboard.press('Tab');
  await expect(table).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => table.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
});

test('FAT6, FI4, FI8: a trade is deleted by keyboard, and is still gone after a reload', async ({ page, request }) => {
  await createTrade(request, { ...validTrade, symbol: 'KEPT' });
  await createTrade(request, validTrade);
  await page.goto('/trades');
  await detailsToggle(page).click();
  const button = page.getByRole('button', { name: 'Delete trade AAPL, 3 Jul 2025' });
  const dialog = page.getByRole('alertdialog', { name: 'Delete AAPL, 3 Jul 2025?' });

  await button.focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(button).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await expectAccessible(page);
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Delete trade' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Deleted AAPL, 3 Jul 2025.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Trades' })).toBeFocused();

  await page.reload();
  await expect(page.getByRole('cell', { name: 'KEPT', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'AAPL', exact: true })).toHaveCount(0);
});

test('FAT2, FI8: the list with no trades is accessible', async ({ page }) => {
  await page.goto('/trades');
  await expect(page.getByText('No trades yet')).toBeVisible();
  await expectAccessible(page);
});

test('FAT3, FI8: a page past the last one is accessible', async ({ page, request }) => {
  await createTrade(request, validTrade);
  await page.goto('/trades?page=99&limit=10');
  await expect(page.getByText('There are no trades on page 99.')).toBeVisible();
  await expectAccessible(page);
});

test('FAT2, FI8: a failed request is accessible', async ({ page }) => {
  await page.route(
    ({ pathname }) => pathname === '/api/trades',
    (route) => route.fulfill({ status: 500 }),
  );
  await page.goto('/trades');
  await expect(page.getByRole('alert')).toBeVisible();
  await expectAccessible(page);
});
