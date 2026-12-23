import { validTrade } from '@trade-scope/shared/fixtures';
import { createTrade, expect, expectAccessible, test } from './support.ts';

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
