import { QueryClient } from '@tanstack/react-query';
import { savedTrade, validTrade } from '@trade-scope/shared/fixtures';
import { http, HttpResponse } from 'msw/http';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { ContractError, HttpError, NetworkError } from '../src/api/errors.ts';
import { queryDefaults } from '../src/api/queryDefaults.ts';
import { createTrade, deleteTrade, getTrade, listTrades } from '../src/api/trades.ts';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const problem = (status: number, title: string, detail: string, errors?: object[]) =>
  HttpResponse.json(
    { type: 'about:blank', title, status, detail, instance: '/api/trades', errors },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
const thrownBy = (promise: Promise<unknown>) =>
  promise.then(
    () => expect.unreachable('the call succeeded'),
    (error: unknown) => error,
  );

describe('success', () => {
  test('listTrades asks for the page and limit', async () => {
    const page = { trades: [savedTrade], totalItems: 11, totalPages: 2, currentPage: 2 };
    let query = '';
    server.use(
      http.get('/api/trades', ({ request }) => {
        query = new URL(request.url).search;
        return HttpResponse.json(page);
      }),
    );
    expect(await listTrades({ page: 2, limit: 10 })).toEqual(page);
    expect(query).toBe('?page=2&limit=10');
  });

  test('getTrade returns the trade', async () => {
    server.use(http.get('/api/trades/1', () => HttpResponse.json(savedTrade)));
    expect(await getTrade(1)).toEqual(savedTrade);
  });

  test('createTrade sends the trade as JSON and returns the id', async () => {
    let sent: unknown;
    server.use(
      http.post('/api/trades', async ({ request }) => {
        expect(request.headers.get('Content-Type')).toBe('application/json');
        sent = await request.json();
        return HttpResponse.json({ id: 7 }, { status: 201 });
      }),
    );
    expect(await createTrade(validTrade)).toBe(7);
    expect(sent).toEqual(validTrade);
  });

  test('deleteTrade returns nothing', async () => {
    server.use(http.delete('/api/trades/1', () => new HttpResponse(null, { status: 204 })));
    expect(await deleteTrade(1)).toBeUndefined();
  });
});

describe('failure', () => {
  test('a 400 keeps every pointer', async () => {
    const errors = [
      { pointer: '/executions/1/filled', message: "Filled can't be more than order" },
      { pointer: '/symbol', message: 'Bad symbol' },
    ];
    server.use(http.post('/api/trades', () => problem(400, 'Bad Request', '2 validation errors occurred.', errors)));
    const error = await thrownBy(createTrade(validTrade));
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({
      status: 400,
      message: '2 validation errors occurred.',
      problem: { title: 'Bad Request', detail: '2 validation errors occurred.', errors },
    });
  });

  test('a 500 has no field errors', async () => {
    server.use(http.get('/api/trades', () => problem(500, 'Internal Server Error', 'Something went wrong.')));
    const error = await thrownBy(listTrades({ page: 1, limit: 25 }));
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ status: 500, problem: { title: 'Internal Server Error' } });
    expect(error).not.toHaveProperty('problem.errors');
  });

  test.each([
    ['HTML', HttpResponse.html('<h1>Bad gateway</h1>', { status: 502 })],
    ['an empty body', new HttpResponse(null, { status: 502 })],
    ['JSON that is not Problem Details', HttpResponse.json({ error: 'x' }, { status: 502 })],
  ])('an error status with %s still gives its status', async (_, response) => {
    server.use(http.get('/api/trades/1', () => response));
    const error = await thrownBy(getTrade(1));
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ status: 502, problem: undefined });
  });

  test('no response is a NetworkError', async () => {
    server.use(http.get('/api/trades/1', () => HttpResponse.error()));
    expect(await thrownBy(getTrade(1))).toBeInstanceOf(NetworkError);
  });

  test.each([
    ['the wrong shape', HttpResponse.json({ ...savedTrade, id: '1' })],
    ['HTML', HttpResponse.html('<!doctype html>')],
  ])('a success with %s is a ContractError', async (_, response) => {
    server.use(http.get('/api/trades/1', () => response));
    expect(await thrownBy(getTrade(1))).toBeInstanceOf(ContractError);
  });

  test('a delete answered with a page, not a 204, is a ContractError', async () => {
    server.use(http.delete('/api/trades/1', () => HttpResponse.html('<!doctype html>')));
    expect(await thrownBy(deleteTrade(1))).toBeInstanceOf(ContractError);
  });

  test('an abort stays an abort', async () => {
    const controller = new AbortController();
    server.use(
      http.get('/api/trades/1', async () => {
        controller.abort();
        await new Promise(() => {});
      }),
    );
    expect(await thrownBy(getTrade(1, controller.signal))).toMatchObject({ name: 'AbortError' });
  });
});

describe('query defaults', () => {
  const client = new QueryClient({ defaultOptions: queryDefaults });

  test.each([
    ['a 404 is not retried', () => problem(404, 'Not Found', 'No such trade.'), 1],
    ['a broken contract is not retried', () => HttpResponse.json({}), 1],
    ['a 500 is retried once', () => problem(500, 'Internal Server Error', 'Something went wrong.'), 2],
    ['a network failure is retried once', () => HttpResponse.error(), 2],
  ])('%s', async (name, respond, expected) => {
    let requests = 0;
    server.use(
      http.get('/api/trades/1', () => {
        requests++;
        return respond();
      }),
    );
    // fetchQuery turns retries off unless told otherwise, so pass the default explicitly.
    const { retry } = queryDefaults.queries ?? {};
    await thrownBy(
      client.fetchQuery({ queryKey: [name], queryFn: ({ signal }) => getTrade(1, signal), retry, retryDelay: 0 }),
    );
    expect(requests).toBe(expected);
  });

  test('a create is never retried, because it could be stored twice', async () => {
    let requests = 0;
    server.use(
      http.post('/api/trades', () => {
        requests++;
        return HttpResponse.error();
      }),
    );
    const mutation = client.getMutationCache().build(client, { mutationFn: createTrade, retryDelay: 0 });
    expect(await thrownBy(mutation.execute(validTrade))).toBeInstanceOf(NetworkError);
    expect(requests).toBe(1);
  });
});
