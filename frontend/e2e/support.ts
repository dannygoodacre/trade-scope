import { AxeBuilder } from '@axe-core/playwright';
import { type APIRequestContext, test as base, expect, type Page } from '@playwright/test';
import { createdTradeSchema, type NewTrade, tradePageSchema } from '@trade-scope/shared';

export { expect };

/** Playwright's `test`, with an empty database at the start of each one. */
export const test = base.extend<{ emptyDatabase: void }>({
  emptyDatabase: [
    async ({ request }, use) => {
      for (;;) {
        const response = await request.get('/api/trades?page=1&limit=50');
        const { trades } = tradePageSchema.parse(await response.json());
        if (trades.length === 0) break;
        for (const { id } of trades) await expect(await request.delete(`/api/trades/${id}`)).toBeOK();
      }
      await use();
    },
    { auto: true },
  ],
});

/** Stores a trade through the API, and returns its id. */
export async function createTrade(request: APIRequestContext, trade: NewTrade): Promise<number> {
  const response = await request.post('/api/trades', { data: trade });
  await expect(response).toBeOK();
  return createdTradeSchema.parse(await response.json()).id;
}

/** FI8: fails with the rule and element of each accessibility violation on the page as it is now. */
export async function expectAccessible(page: Page) {
  // Text that's still fading in has too little contrast. allSettled, because one that's cancelled rejects.
  await page.evaluate(async () => {
    await Promise.allSettled(document.getAnimations().map((animation) => animation.finished));
  });
  const { violations } = await new AxeBuilder({ page }).analyze();
  const found = violations.flatMap(({ id, help, nodes }) => nodes.map((node) => `${id} (${help}): ${node.html}`));
  expect(found, 'accessibility violations').toEqual([]);
}
