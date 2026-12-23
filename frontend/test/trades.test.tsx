import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Trade } from '@trade-scope/shared';
import { savedTrade } from '@trade-scope/shared/fixtures';
import { http, HttpResponse } from 'msw/http';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { formatDate, formatDateTime, formatPnl, formatTime, tradeName } from '../src/features/trades/format.ts';
import { open } from './open.tsx';

const server = setupServer();
let requests: string[] = [];
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => {
  requests = [];
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.unstubAllEnvs();
});
afterAll(() => server.close());

/** Answers list requests with `respond`, and records their query strings. */
const answer = (respond: (page: number, limit: number) => Response | Promise<Response>) =>
  server.use(
    http.get('/api/trades', ({ request }) => {
      const { search, searchParams } = new URL(request.url);
      requests.push(search);
      return respond(Number(searchParams.get('page')), Number(searchParams.get('limit')));
    }),
  );
const pageOf = (trades: Trade[], totalItems = trades.length, page = 1, limit = 25) =>
  HttpResponse.json({ trades, totalItems, totalPages: Math.ceil(totalItems / limit), currentPage: page });
/** 30 trades, whose symbols are T1 to T30. */
const thirty = (page: number, limit: number) => {
  const all = Array.from({ length: 30 }, (_, i): Trade => ({ ...savedTrade, id: i + 1, symbol: `T${i + 1}` }));
  return pageOf(all.slice((page - 1) * limit, page * limit), 30, page, limit);
};
const serverError = () => new HttpResponse(null, { status: 500 });

const link = (name: string) => screen.getByRole('link', { name });
const rowOf = async (symbol: string) => {
  const row = (await screen.findByRole('cell', { name: symbol })).closest('tr');
  if (!row) throw new Error(`${symbol} is not in a row`);
  return row;
};
const cells = (row: HTMLElement) =>
  within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent);

describe('formats', () => {
  test.each([
    ['25.00', '+25.00'],
    ['-25.00', '\u221225.00'],
    ['1234.5678', '+1,234.5678'],
    ['-0.0001', '\u22120.0001'],
    ['0.00', '0.00'],
    ['0.0000', '0.00'],
    ['1.2000', '+1.20'],
    ['100.5000', '+100.50'],
    ['-90071992547409931234.5670', '\u221290,071,992,547,409,931,234.567'],
  ])('FAT4: gross P&L %s shows as %s, dropping only zeros past the second place', (value, shown) => {
    expect(formatPnl(value)).toBe(shown);
  });

  test.each([
    ['America/New_York', '05:30:07', [2025, 6, 2], '20:15:00'],
    ['Asia/Tokyo', '18:30:07', [2025, 6, 3], '09:15:00'],
  ] as const)('FI6: under %s, dates stay on their day and times are local', (zone, time, [y, m, d], newsTime) => {
    vi.stubEnv('TZ', zone);
    const short = (date: Date) => date.toLocaleDateString(undefined, { dateStyle: 'short' });
    expect(formatDate('2025-07-03')).toBe(short(new Date(2025, 6, 3)));
    expect(formatTime('2025-07-03T09:30:07.000Z')).toBe(time);
    expect(formatDateTime('2025-07-03T00:15:00.000Z')).toBe(`${short(new Date(y, m, d))} ${newsTime}`);
  });

  test('FI6: midnight is 00, not 24', () => {
    vi.stubEnv('TZ', 'UTC');
    expect(formatTime('2025-07-03T00:00:00.000Z')).toBe('00:00:00');
  });
});

describe('rows', () => {
  test('FAT4: a losing short, with grouped numbers', async () => {
    const summary = { ...savedTrade.summary, direction: 'SHORT', shares: 1200, grossPnl: '-25.00' } as const;
    answer(() => pageOf([{ ...savedTrade, summary }]));
    open('/trades');
    expect(cells(await rowOf('AAPL'))).toEqual([
      '',
      formatDate('2025-07-03'),
      'AAPL',
      'Short',
      '1,200',
      '\u221225.00',
      'Information Technology',
      '1,000,000',
      '5,000,000',
    ]);
    expect(screen.getByText('\u221225.00').className).toBe('text-loss');
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Details',
      'Date',
      'Symbol',
      'Direction',
      'Shares',
      'Gross P&L',
      'Sector',
      'Volume',
      'Float',
    ]);
  });

  test('FAT4: profit has its own style, and zero has none', async () => {
    const flat = { ...savedTrade, id: 2, summary: { ...savedTrade.summary, grossPnl: '0.00' } };
    answer(() => pageOf([savedTrade, flat]));
    open('/trades');
    expect((await screen.findByText('+25.00')).className).toBe('text-profit');
    expect(screen.getByText('0.00').className).toBe('');
  });

  test("FI2: rows keep the API's order, and the summary is shown even where it disagrees with the executions", async () => {
    const odd = { ...savedTrade, id: 9, symbol: 'ZZZ', date: '2020-01-01' };
    const summary = { ...savedTrade.summary, direction: 'SHORT', shares: 7, grossPnl: '-1.00' } as const;
    answer(() => pageOf([odd, { ...savedTrade, symbol: 'AAA', summary }]));
    open('/trades');
    await rowOf('ZZZ');
    const rows = screen.getAllByRole('row').slice(1).map(cells);
    expect(rows.map((row) => row[2])).toEqual(['ZZZ', 'AAA']);
    expect(rows[1]?.slice(3, 6)).toEqual(['Short', '7', '\u22121.00']);
  });

  test('FAT5, FI2: an expanded row shows its executions in API order, and the news with its time', async () => {
    vi.stubEnv('TZ', 'America/New_York');
    const [buy, sell] = savedTrade.executions;
    if (!buy || !sell) throw new Error('the fixture has two executions');
    const executions = [
      { ...sell, price: '1234.5000', order: 1500 },
      { ...buy, price: '1.50' },
    ];
    const news = 'First line\nSecond line';
    answer(() => pageOf([{ ...savedTrade, executions, news, newsTime: '2025-07-03T00:15:00.000Z' }]));
    open('/trades');
    const toggle = await screen.findByRole('button', { name: `Details of AAPL, ${formatDate('2025-07-03')}` });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const table = screen.getByRole('table', { name: /^Executions of AAPL/ });
    expect(document.getElementById(toggle.getAttribute('aria-controls') ?? '')?.contains(table)).toBe(true);
    expect(within(table).getAllByRole('row').slice(1).map(cells)).toEqual([
      ['05:45:00', 'SELL', '1234.5000', '1,500', '100'],
      ['05:30:00', 'BUY', '1.50', '100', '100'],
    ]);
    expect(screen.getByText(/First line/).textContent).toBe(news);
    expect(screen.getByText(formatDateTime('2025-07-03T00:15:00.000Z'))).toBeTruthy();

    fireEvent.click(toggle);
    expect(screen.queryByRole('table', { name: /^Executions/ })).toBeNull();
  });

  test('FAT5: a click anywhere on the row or on its button toggles it, but selecting text does not', async () => {
    answer(() => pageOf([savedTrade]));
    open('/trades');
    const row = await rowOf('AAPL');
    const button = within(row).getByRole('button');
    const expanded = () => button.getAttribute('aria-expanded');

    fireEvent.click(screen.getByRole('cell', { name: 'AAPL' }));
    expect(expanded()).toBe('true');
    fireEvent.click(button);
    expect(expanded()).toBe('false');

    getSelection()?.selectAllChildren(screen.getByRole('cell', { name: 'AAPL' }));
    fireEvent.click(screen.getByRole('cell', { name: 'AAPL' }));
    expect(expanded()).toBe('false');
    fireEvent.click(button);
    expect(expanded()).toBe('true');
    getSelection()?.removeAllRanges();
  });

  test('FAT5: without news, nothing about news shows, and the row stays open through a refetch', async () => {
    answer(() => pageOf([savedTrade]));
    const { client } = open('/trades');
    fireEvent.click(await screen.findByRole('button', { name: /^Details of AAPL/ }));
    expect(screen.queryByText(/News/)).toBeNull();
    answer(() => pageOf([{ ...savedTrade, id: 2, symbol: 'NEW' }, savedTrade]));
    await act(() => client.invalidateQueries({ queryKey: ['trades'] }));
    await rowOf('NEW');
    expect(screen.getAllByRole('table', { name: /^Executions/ })).toHaveLength(1);
    expect(screen.getByRole('table', { name: /^Executions of AAPL/ })).toBeTruthy();
  });
});

describe('paging', () => {
  test('FAT3: the URL decides the request, and next keeps the rows until the new ones arrive', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    answer(async (page, limit) => {
      if (page === 3) await held;
      return thirty(page, limit);
    });
    const { router } = open('/trades?page=2&limit=10');
    await rowOf('T11');
    expect(requests).toEqual(['?page=2&limit=10']);
    const busy = () => screen.getByRole('table', { name: 'Trades' }).closest('[aria-busy]')?.getAttribute('aria-busy');
    expect(busy()).toBe('false');

    fireEvent.click(link('Next'));
    await screen.findByText('Loading…');
    expect(router.state.location.search).toBe('?page=3&limit=10');
    expect(screen.getByText('Page 3 of 3')).toBeTruthy();
    expect(screen.getByRole('cell', { name: 'T11' })).toBeTruthy();
    expect(busy()).toBe('true');

    release();
    await rowOf('T21');
    expect(screen.queryByRole('cell', { name: 'T11' })).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Page 3 loaded');
    expect(busy()).toBe('false');

    // The last page: Next stays where it is, but does nothing.
    expect(link('Next').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(link('Next'));
    expect(router.state.location.search).toBe('?page=3&limit=10');

    await act(() => router.navigate(-1));
    await rowOf('T11');
    expect(router.state.location.search).toBe('?page=2&limit=10');
  });

  test.each([
    ['?limit=7', '?page=1&limit=25'],
    ['?page=2&limit=7', '?page=2&limit=25'],
    ['?page=2&limit=1e1', '?page=2&limit=25'],
    ['?page=0&limit=10', '?page=1&limit=10'],
    ['?page=abc', '?page=1&limit=25'],
    ['?page=1.5', '?page=1&limit=25'],
    ['?page=99999999999999999999', '?page=1&limit=25'],
  ])('FAT3: %s is corrected to %s, in place and with one request', async (typed, corrected) => {
    answer(thirty);
    const { router } = open(`/trades${typed}`);
    await rowOf(corrected.includes('page=2') ? 'T26' : 'T1');
    expect(router.state.location.search).toBe(corrected);
    expect(router.state.historyAction).toBe('REPLACE');
    expect(requests).toEqual([corrected]);
  });

  test('FI3: without parameters it is page 1 of 25, and the URL is left alone', async () => {
    answer(thirty);
    const { router } = open('/trades');
    await rowOf('T25');
    expect(requests).toEqual(['?page=1&limit=25']);
    expect(router.state.location.search).toBe('');
  });

  test('FI3: changing the size goes to the page that has the first row showing', async () => {
    answer(thirty);
    const { router } = open('/trades?page=3&limit=10');
    await rowOf('T21');
    expect(link('10 rows per page').getAttribute('aria-current')).toBe('true');
    fireEvent.click(link('25 rows per page'));
    await rowOf('T1');
    expect(screen.getByRole('cell', { name: 'T21' })).toBeTruthy();
    expect(router.state.location.search).toBe('?page=1&limit=25');
    expect(screen.getByText('Page 1 of 2')).toBeTruthy();
  });

  test('FAT3: a page past the end says so, with a way back', async () => {
    answer(thirty);
    const { router } = open('/trades?page=9&limit=10');
    expect(await screen.findByText('There are no trades on page 9.')).toBeTruthy();
    expect(screen.queryByText('No trades yet')).toBeNull();
    fireEvent.click(link('Go to the last page (3)'));
    await rowOf('T21');
    expect(router.state.location.search).toBe('?page=3&limit=10');
  });
});

describe('empty and error', () => {
  test('FAT2: no trades', async () => {
    answer(() => pageOf([]));
    open('/trades');
    expect(screen.getByText('Loading…')).toBeTruthy();
    expect(await screen.findByText('No trades yet')).toBeTruthy();
    expect(link('Add your first trade').getAttribute('href')).toBe('/trades/new');
    expect(screen.queryByText('Loading…')).toBeNull();
  });

  test.each([
    ['a 500', serverError, "The server couldn't load your trades."],
    ['no response', () => HttpResponse.error(), "Can't reach the server."],
    ['a broken contract', () => HttpResponse.json({ nope: 1 }), "The server's response couldn't be read."],
  ])('FAT2: %s shows an error, and Retry refetches', async (_, respond, message) => {
    answer(respond);
    open('/trades');
    expect((await screen.findByRole('alert')).textContent).toContain(message);
    expect(screen.queryByText(/No trades/)).toBeNull();

    answer(() => pageOf([savedTrade]));
    const before = requests.length;
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await rowOf('AAPL');
    expect(requests).toHaveLength(before + 1);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Trades' }));
  });

  test('FAT2: a refetch that fails keeps the rows and says so', async () => {
    answer(() => pageOf([savedTrade]));
    const { client } = open('/trades');
    await rowOf('AAPL');
    answer(serverError);
    await act(() => client.invalidateQueries({ queryKey: ['trades'] }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      "The server couldn't load your trades. The trades shown may be out of date.",
    );
    expect(screen.getByRole('cell', { name: 'AAPL' })).toBeTruthy();

    answer(() => pageOf([savedTrade]));
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(screen.getByRole('cell', { name: 'AAPL' })).toBeTruthy();
  });
});

describe('delete', () => {
  const dialogModule = '../src/features/trades/DeleteTradeDialog.tsx';
  const button = (name: string) => screen.getByRole('button', { name });
  const heading = () => screen.getByRole('heading', { name: 'Trades' });
  const dialog = () => screen.queryByRole('alertdialog');

  let deletes: string[] = [];
  /** Answers delete requests with `respond`, and records the ids. */
  const answerDelete = (respond: () => Response | Promise<Response>) =>
    server.use(
      http.delete('/api/trades/:id', ({ params }) => {
        deletes.push(String(params['id']));
        return respond();
      }),
    );
  const deleted = () => new HttpResponse(null, { status: 204 });
  beforeEach(() => {
    deletes = [];
  });

  /** Opens the row and its dialog. Returns the row's button. */
  const ask = async (trade: Trade) => {
    fireEvent.click(await screen.findByRole('button', { name: `Details of ${tradeName(trade)}` }));
    const trigger = button(`Delete trade ${tradeName(trade)}`);
    fireEvent.click(trigger);
    await screen.findByRole('alertdialog');
    return trigger;
  };
  const confirm = () => fireEvent.click(button('Delete trade'));

  // First, because a module that has loaded once isn't loaded again.
  test('FI7: if the dialog cannot be loaded, the row says so', async () => {
    vi.doMock(dialogModule, () => {
      throw new Error('not reachable');
    });
    answer(() => pageOf([savedTrade]));
    open('/trades');
    fireEvent.click(await screen.findByRole('button', { name: /^Details of AAPL/ }));
    fireEvent.click(button(`Delete trade ${tradeName(savedTrade)}`));
    expect((await screen.findByRole('alert')).textContent).toContain("Couldn't open the delete dialog.");
    vi.doUnmock(dialogModule);

    fireEvent.click(button(`Delete trade ${tradeName(savedTrade)}`));
    expect(await screen.findByRole('alertdialog')).toBeTruthy();
    expect(screen.queryByText(/Couldn't open/)).toBeNull();
  });

  test('FAT6, FI8: the dialog names the trade; Cancel and Escape send nothing and give focus back', async () => {
    answer(() => pageOf([savedTrade]));
    answerDelete(deleted);
    open('/trades');
    const trigger = await ask(savedTrade);
    expect(screen.getByRole('alertdialog', { name: `Delete ${tradeName(savedTrade)}?` })).toBeTruthy();
    expect(document.getElementById(dialog()?.getAttribute('aria-describedby') ?? '')?.textContent).toContain('undone');

    // A click in the dialog must not reach the row, which would close it.
    fireEvent.click(screen.getByText(/undone/));
    fireEvent.click(button('Cancel'));
    await waitFor(() => expect(dialog()).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));

    fireEvent.click(trigger);
    fireEvent.keyDown(await screen.findByRole('alertdialog'), { key: 'Escape' });
    await waitFor(() => expect(dialog()).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    expect(deletes).toEqual([]);
    expect(requests).toHaveLength(1);
  });

  test('FAT6, FI4: confirming twice sends one DELETE; then the list refetches, a toast shows and focus moves on', async () => {
    const other = { ...savedTrade, id: 2, symbol: 'MSFT' };
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    answer(() => pageOf([savedTrade, other]));
    answerDelete(async () => {
      await held;
      return deleted();
    });
    open('/trades');
    await ask(savedTrade);
    const confirmButton = button('Delete trade');
    confirmButton.focus();
    confirm();
    fireEvent.click(confirmButton);
    expect(confirmButton.textContent).toBe('Deleting…');
    expect(document.activeElement).toBe(confirmButton);
    fireEvent.keyDown(confirmButton, { key: 'Escape' });
    expect(dialog()).toBeTruthy();

    // The refetch fails: the deleted trade must not stay on screen even then.
    answer(serverError);
    release();
    expect(await screen.findByText(`Deleted ${tradeName(savedTrade)}.`)).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('cell', { name: 'AAPL' })).toBeNull());
    expect(screen.getByRole('cell', { name: 'MSFT' })).toBeTruthy();
    await screen.findByText(/may be out of date/);
    expect(deletes).toEqual(['1']);
    expect(requests.length).toBeGreaterThan(1);
    await waitFor(() => expect(document.activeElement).toBe(heading()));
  });

  test('FAT7: deleting the only row on page 3 goes to page 2, and never says page 3 is empty', async () => {
    const all = Array.from({ length: 21 }, (_, i): Trade => ({ ...savedTrade, id: i + 1, symbol: `T${i + 1}` }));
    answer((page, limit) => pageOf(all.slice((page - 1) * limit, page * limit), all.length, page, limit));
    answerDelete(() => {
      all.pop();
      return deleted();
    });
    const { router } = open('/trades?page=3&limit=10');
    await ask({ ...savedTrade, symbol: 'T21' });
    const seen: string[] = [];
    const observer = new MutationObserver(() => seen.push(document.body.textContent));
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    confirm();
    await rowOf('T20');
    observer.disconnect();

    expect(seen.join()).not.toMatch(/no trades/i);
    expect(router.state.location.search).toBe('?page=2&limit=10');
    expect(router.state.historyAction).toBe('REPLACE');
    expect(screen.getByText('Page 2 of 2')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(heading()));
  });

  test('FAT7: deleting the only trade ends on "No trades yet"', async () => {
    let trades = [savedTrade];
    answer(() => pageOf(trades));
    answerDelete(() => {
      trades = [];
      return deleted();
    });
    open('/trades');
    await ask(savedTrade);
    confirm();
    expect(await screen.findByText('No trades yet')).toBeTruthy();
  });

  test.each([
    ['a 500', serverError, `The server couldn't delete ${tradeName(savedTrade)}.`],
    ['no response', () => HttpResponse.error(), `${tradeName(savedTrade)} may not have been deleted`],
  ])('FAT6: after %s the row stays, a toast says so, and the button can be used again', async (_, respond, message) => {
    answer(() => pageOf([savedTrade]));
    answerDelete(respond);
    open('/trades');
    const trigger = await ask(savedTrade);
    confirm();
    expect(await screen.findByText(message, { exact: false })).toBeTruthy();
    await waitFor(() => expect(dialog()).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    // A request that got no answer may still have worked, so the list is asked again.
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(screen.getByRole('cell', { name: 'AAPL' })).toBeTruthy();
    expect(deletes).toEqual(['1']);
  });

  test('FAT6, FI4: a 404 means it was already deleted, so the row goes away', async () => {
    let trades = [savedTrade];
    answer(() => pageOf(trades));
    answerDelete(() => new HttpResponse(null, { status: 404 }));
    open('/trades');
    await ask(savedTrade);
    trades = [];
    confirm();
    expect(await screen.findByText(`${tradeName(savedTrade)} was already deleted.`)).toBeTruthy();
    expect(await screen.findByText('No trades yet')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(heading()));
  });
});
