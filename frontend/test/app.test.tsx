import { cleanup, fireEvent, screen } from '@testing-library/react';
import { SIDES } from '@trade-scope/shared';
import { http, HttpResponse } from 'msw/http';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, test } from 'vitest';
import { open } from './open.tsx';

const server = setupServer(
  http.get('/api/trades', () => HttpResponse.json({ trades: [], totalItems: 0, totalPages: 0, currentPage: 1 })),
);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(cleanup);
afterAll(() => server.close());

test('FAT1: / lands on /trades, replacing the history entry', async () => {
  const { router } = open('/');
  expect(await screen.findByRole('heading', { name: 'Trades' })).toBeTruthy();
  expect(router.state.location.pathname).toBe('/trades');
  expect(router.state.historyAction).toBe('REPLACE');
});

test('FAT1: an unknown path shows not found, with a link to /trades', async () => {
  open('/nope');
  expect(screen.getByRole('heading', { name: 'Page not found' })).toBeTruthy();
  fireEvent.click(screen.getByRole('link', { name: 'Go to trades' }));
  expect(await screen.findByRole('heading', { name: 'Trades' })).toBeTruthy();
});

test('FAT1: nav links change route without reloading the page', async () => {
  open('/trades');
  for (const name of ['New trade', 'Trades']) {
    const link = screen.getByRole('link', { name });
    // fireEvent returns false when the default action, a document load, was prevented.
    expect(fireEvent.click(link)).toBe(false);
    expect(await screen.findByRole('heading', { name })).toBeTruthy();
    expect(screen.getAllByRole('link', { current: 'page' })).toEqual([link]);
  }
});

test('shared resolves from source, without a build', () => {
  expect(SIDES).toContain('BUY');
});
