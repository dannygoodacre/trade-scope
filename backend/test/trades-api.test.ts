import {
  createdTradeSchema,
  type NewTrade,
  problemSchema,
  summariseTrade,
  tradePageSchema,
  tradeSchema,
} from '@trade-scope/shared';
import { savedTrade, validTrade } from '@trade-scope/shared/fixtures';
import { type Kysely, sql } from 'kysely';
import request, { type Response } from 'supertest';
import { afterEach, describe, expect, vi } from 'vitest';
import { createApp } from '../src/app.ts';
import type { Database } from '../src/db/database.ts';
import { test } from './database.ts';

const [buy, sell] = validTrade.executions as [NewTrade['executions'][number], NewTrade['executions'][number]];
const withTrade = (fields: object) => ({ ...validTrade, ...fields });
const withBuy = (fields: object) => withTrade({ executions: [{ ...buy, ...fields }, sell] });
const withSell = (fields: object) => withTrade({ executions: [buy, { ...sell, ...fields }] });

const post = (db: Kysely<Database>, body: object) => request(createApp(db)).post('/api/trades').send(body);
const get = (db: Kysely<Database>, id: number | string) => request(createApp(db)).get(`/api/trades/${id}`);
const body = (response: Response) => JSON.parse(response.text) as unknown;
const remove = (db: Kysely<Database>, id: number | string) => request(createApp(db)).delete(`/api/trades/${id}`);

async function list(db: Kysely<Database>, query = '') {
  const response = await request(createApp(db)).get(`/api/trades${query}`);
  expect(response.status, response.text).toBe(200);
  return tradePageSchema.parse(body(response));
}

/** Posts a trade that must be accepted, and reads it back from its `Location`. */
async function create(db: Kysely<Database>, trade: object) {
  const created = await post(db, trade);
  expect(created.status, created.text).toBe(201);
  const { id } = createdTradeSchema.parse(body(created));
  expect(created.headers.location).toBe(`/api/trades/${id}`);
  const read = await request(createApp(db)).get(`/api/trades/${id}`);
  expect(read.status, read.text).toBe(200);
  return tradeSchema.parse(body(read));
}

function problem(response: Response, status: number) {
  expect(response.status, response.text).toBe(status);
  expect(response.headers['content-type']).toBe('application/problem+json');
  return problemSchema.parse(body(response));
}

const rowCounts = async (db: Kysely<Database>) => [
  (await db.selectFrom('trades').select('id').execute()).length,
  (await db.selectFrom('executions').select('id').execute()).length,
];

/** Posts a trade that must be refused with nothing stored, and returns where the errors are. */
async function refused(db: Kysely<Database>, trade: object) {
  const { errors = [] } = problem(await post(db, trade), 400);
  await expect(rowCounts(db)).resolves.toEqual([0, 0]);
  return errors.map((error) => error.pointer);
}

/** Fakes only `Date`, so Supertest's timers still run. */
function setNow(now: string) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(now));
}
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('BAT1, BAT13, BAT14, BI8: a created trade is read back with its LONG summary', async ({ db }) => {
  const created = await post(db, validTrade);
  expect(created.status).toBe(201);
  expect(created.headers.location).toBe('/api/trades/1');
  expect(body(created)).toStrictEqual({ id: 1 });
  const read = await get(db, 1);
  expect(read.status).toBe(200);
  expect(tradeSchema.parse(body(read))).toStrictEqual(savedTrade);
});

test('BI8: the summary comes from the stored executions on every read', async ({ db }) => {
  await create(db, validTrade);
  await db.updateTable('executions').set({ price: '2.00' }).where('side', '=', 'SELL').execute();
  expect(tradeSchema.parse(body(await get(db, 1))).summary.grossPnl).toBe('50.00');
});

describe('BAT2, BI6: normalised text', () => {
  test('a symbol is stored trimmed and upper-cased', async ({ db }) => {
    await expect(create(db, withTrade({ symbol: ' aapl ' }))).resolves.toMatchObject({ symbol: 'AAPL' });
  });

  test.for<[string, object, string]>([
    ['a blank symbol', { symbol: '   ' }, '/symbol'],
    ['blank news', { news: '  ', newsTime: '2025-07-03T08:00:00+00:00' }, '/news'],
    ['news of 2001 characters', { news: 'x'.repeat(2001), newsTime: '2025-07-03T08:00:00+00:00' }, '/news'],
    ['the sector Technology', { sector: 'Technology' }, '/sector'],
    ['a lower-case sector', { sector: 'information technology' }, '/sector'],
  ])('%s is 400', async ([, fields, pointer], { db }) => {
    await expect(refused(db, withTrade(fields))).resolves.toEqual([pointer]);
  });

  test.for<object>([
    { news: 'x'.repeat(2000), newsTime: '2025-07-03T08:00:00+00:00' },
    { sector: 'Information Technology' },
    { sector: 'Other' },
  ])('case %# at the limit is accepted', async (fields, { db }) => {
    await expect(create(db, withTrade(fields))).resolves.toMatchObject(
      'news' in fields ? { news: fields.news } : fields,
    );
  });
});

describe('BAT3, BI3: quantities and price', () => {
  test.for<[string, object, string]>([
    ['a fractional filled', withBuy({ filled: 10.5 }), '/executions/0/filled'],
    ['filled greater than order', withBuy({ order: 99 }), '/executions/0/filled'],
    ['price "0"', withBuy({ price: '0' }), '/executions/0/price'],
    ['price "1.2.3"', withBuy({ price: '1.2.3' }), '/executions/0/price'],
    ['a price with 5 decimal places', withBuy({ price: '1.23456' }), '/executions/0/price'],
    ['a numeric price', withBuy({ price: 1.5 }), '/executions/0/price'],
    ['BI6: a string volume', withTrade({ volume: '5' }), '/volume'],
    ['BI6: a boolean float', withTrade({ float: true }), '/float'],
  ])('%s is 400', async ([, trade, pointer], { db }) => {
    await expect(refused(db, trade)).resolves.toEqual([pointer]);
  });

  test('a price of 4 decimal places is stored as sent', async ({ db }) => {
    const { executions } = await create(db, withBuy({ price: '0.4512' }));
    expect(executions[0]?.price).toBe('0.4512');
  });
});

describe('BAT4, BI1: sides', () => {
  test.for<[string, object, string]>([
    ['one execution', withTrade({ executions: [buy] }), '/executions'],
    ['two BUYs and no SELL', withSell({ side: 'BUY' }), '/executions'],
    ['a numeric side', withBuy({ side: 0 }), '/executions/0/side'],
    ['a lower-case side', withBuy({ side: 'buy' }), '/executions/0/side'],
  ])('%s is 400', async ([, trade, pointer], { db }) => {
    await expect(refused(db, trade)).resolves.toEqual([pointer]);
  });
});

test('BAT5, BI2: a trade that is not closed is 400, saying so', async ({ db }) => {
  const { errors } = problem(await post(db, withSell({ filled: 90 })), 400);
  expect(errors).toEqual([
    { pointer: '/executions', message: "The trade isn't closed: shares bought and sold must be equal" },
  ]);
  await expect(rowCounts(db)).resolves.toEqual([0, 0]);
});

test.for<[string, string, string, string]>([
  ['BAT6, BAT14, BI1: a winning', '2.00', '1.80', '20.00'],
  ['BAT14: a losing', '1.50', '1.75', '-25.00'],
])('%s SHORT trade has its summary', async ([, sellPrice, buyPrice, grossPnl], { db }) => {
  const executions = [
    { ...sell, price: sellPrice, madeAt: buy.madeAt },
    { ...buy, price: buyPrice, madeAt: sell.madeAt },
  ];
  const { summary } = await create(db, withTrade({ executions }));
  expect(summary).toMatchObject({ direction: 'SHORT', shares: 100, grossPnl });
});

test('BAT14: a losing LONG trade has a negative gross P&L', async ({ db }) => {
  const executions = [
    { ...buy, price: '1.75' },
    { ...sell, price: '1.50' },
  ];
  const { summary } = await create(db, withTrade({ executions }));
  expect(summary).toMatchObject({ direction: 'LONG', grossPnl: '-25.00' });
});

describe('BAT7, BI4: execution time', () => {
  test('a time on the next day in the offset sent is 400, even if UTC is still on the date', async ({ db }) => {
    await expect(refused(db, withSell({ madeAt: '2025-07-04T00:30:00+01:00' }))).resolves.toEqual([
      '/executions/1/madeAt',
    ]);
  });

  test('a time after now is 400, and accepted by the same app once it has passed', async ({ db }) => {
    setNow('2025-07-03T09:44:59Z');
    const app = createApp(db);
    const early = problem(await request(app).post('/api/trades').send(validTrade), 400);
    expect(early.errors?.map((error) => error.pointer)).toEqual(['/executions/1/madeAt']);
    vi.setSystemTime(new Date('2025-07-03T09:45:00Z'));
    expect((await request(app).post('/api/trades').send(validTrade)).status).toBe(201);
  });

  test("a time on the date in its offset, but the day before in UTC, is stored as that day's", async ({ db }) => {
    const { date, executions } = await create(db, withBuy({ madeAt: '2025-07-03T00:30:00+01:00' }));
    expect(date).toBe('2025-07-03');
    expect(executions[0]?.madeAt).toBe('2025-07-02T23:30:00.000Z');
  });

  test('today in an offset ahead of UTC, sent before UTC midnight, is 201', async ({ db }) => {
    setNow('2025-07-02T23:30:00Z');
    const executions = [
      { ...buy, madeAt: '2025-07-03T08:00:00+09:00' },
      { ...sell, madeAt: '2025-07-03T08:15:00+09:00' },
    ];
    await create(db, withTrade({ executions }));
  });

  test.for(['0000-01-01T00:00:00+01:00', '9999-12-31T23:00:00-02:00'])(
    '%s, outside the storable years in UTC, is 400 rather than 500',
    async (time, { db }) => {
      const date = time.slice(0, 10);
      const executions = [
        { ...buy, madeAt: time },
        { ...sell, madeAt: time },
      ];
      await expect(refused(db, withTrade({ date, executions }))).resolves.toEqual([
        '/executions/0/madeAt',
        '/executions/1/madeAt',
      ]);
    },
  );
});

describe('BAT8, BI5: news', () => {
  const news = 'Earnings beat';

  test.for<[string, object, string]>([
    ['news without a time', { news }, '/newsTime'],
    ['a time without news', { newsTime: '2025-07-03T08:00:00+00:00' }, '/news'],
    ['news after the last execution', { news, newsTime: '2025-07-03T10:00:00+00:00' }, '/newsTime'],
    // Before the executions as an instant, so only the date is wrong.
    ['news dated the next day', { news, newsTime: '2025-07-04T00:00:00+18:00' }, '/newsTime'],
  ])('%s is 400', async ([, fields, pointer], { db }) => {
    await expect(refused(db, withTrade(fields))).resolves.toEqual([pointer]);
  });

  test('news from the evening before is stored', async ({ db }) => {
    const trade = await create(db, withTrade({ news, newsTime: '2025-07-02T20:00:00+00:00' }));
    expect(trade).toMatchObject({ news, newsTime: '2025-07-02T20:00:00.000Z' });
  });
});

describe('BAT9: strict and malformed', () => {
  test.for<[string, object, string]>([
    ['on the trade', withTrade({ id: 7 }), '/id'],
    ['on an execution', withBuy({ fee: '1' }), '/executions/0/fee'],
  ])('an unknown field %s is 400', async ([, trade, pointer], { db }) => {
    await expect(refused(db, trade)).resolves.toEqual([pointer]);
  });

  test('a malformed JSON body is 400', async ({ db }) => {
    const response = await request(createApp(db)).post('/api/trades').type('json').send('{"symbol":');
    expect(problem(response, 400).detail).toBe('Malformed JSON body');
  });
});

test('BAT10, BI7: a failed execution insert leaves no trade, and the 500 leaks nothing', async ({ db }) => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  // Fails inside SQLite on the second execution, after the trade and the first are inserted.
  await sql`
    CREATE TRIGGER fail_sell BEFORE INSERT ON executions WHEN NEW.side = 'SELL'
    BEGIN SELECT RAISE(ABORT, 'secret-9f3a'); END
  `.execute(db);
  const response = await post(db, validTrade);
  expect(problem(response, 500).detail).toBe('An unexpected error occurred');
  expect(response.text).not.toContain('secret-9f3a');
  expect(response.headers).not.toHaveProperty('location');
  expect(logged).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('secret-9f3a'));
  await expect(rowCounts(db)).resolves.toEqual([0, 0]);
});

test('BAT21: two trades in one symbol on one date are both created and listed', async ({ db }) => {
  const first = await create(db, validTrade);
  const second = await create(db, validTrade);
  expect(second.id).not.toBe(first.id);
  await expect(list(db)).resolves.toMatchObject({ trades: [second, first], totalItems: 2 });
});

describe('BAT11, BI9: list', () => {
  test('no trades is an empty first page', async ({ db }) => {
    await expect(list(db)).resolves.toStrictEqual({ trades: [], totalItems: 0, totalPages: 0, currentPage: 1 });
  });

  test('30 trades are paged, 25 to a page by default', async ({ db }) => {
    for (let i = 0; i < 30; i++) await create(db, validTrade);
    await expect(list(db)).resolves.toMatchObject({ totalItems: 30, totalPages: 2, currentPage: 1 });
    expect((await list(db)).trades).toHaveLength(25);
    const second = await list(db, '?page=2&limit=25');
    expect(second).toMatchObject({ totalItems: 30, totalPages: 2, currentPage: 2 });
    expect(second.trades).toHaveLength(5);
    expect((await list(db, '?limit=100')).trades).toHaveLength(30);
  });

  test('trades on one date are each on one page, by id descending', async ({ db }) => {
    for (let i = 0; i < 3; i++) await create(db, validTrade);
    const pages = await Promise.all([1, 2, 3].map((page) => list(db, `?page=${page}&limit=1`)));
    expect(pages.map((p) => p.trades.map((t) => t.id))).toEqual([[3], [2], [1]]);
  });

  test('a later date comes first, whatever the id', async ({ db }) => {
    await create(db, validTrade);
    const executions = [
      { ...buy, madeAt: '2025-07-02T09:30:00+00:00' },
      { ...sell, madeAt: '2025-07-02T09:45:00+00:00' },
    ];
    await create(db, withTrade({ date: '2025-07-02', executions }));
    expect((await list(db)).trades.map((t) => t.id)).toEqual([1, 2]);
  });

  test('executions inserted out of time order are returned by madeAt', async ({ db }) => {
    await create(db, withTrade({ executions: [sell, buy] }));
    const { trades } = await list(db);
    expect(trades[0]?.executions.map((e) => e.side)).toEqual(['BUY', 'SELL']);
  });

  test.for([99, Number.MAX_SAFE_INTEGER])('page %s, past the end, is empty', async (page, { db }) => {
    await create(db, validTrade);
    await expect(list(db, `?page=${page}&limit=100`)).resolves.toStrictEqual({
      trades: [],
      totalItems: 1,
      totalPages: 1,
      currentPage: page,
    });
  });

  test('BAT14, BI8: every listed trade has the summary of its own executions', async ({ db }) => {
    await create(db, validTrade);
    await create(db, withSell({ price: '1.25' }));
    const { trades } = await list(db);
    expect(trades.map((t) => t.summary)).toEqual(trades.map((t) => summariseTrade(t.executions)));
    expect(trades.map((t) => t.summary.grossPnl)).toEqual(['-25.00', '25.00']);
  });
});

describe('BAT12: list parameters', () => {
  test.for<[string, string]>([
    ['limit=0', '/limit'],
    ['limit=101', '/limit'],
    ['page=0', '/page'],
    ['page=abc', '/page'],
    ['page=', '/page'],
    ['page', '/page'],
    ['page=-1', '/page'],
    ['page=1.5', '/page'],
    ['page=01', '/page'],
    ['page=1e3', '/page'],
    ['page=0x1', '/page'],
    ['page=%201', '/page'],
    ['page=%2B1', '/page'],
    ['page=9007199254740993', '/page'],
    [`page=${'1'.repeat(400)}`, '/page'],
    ['page=1&page=1', '/page'],
    ['limit=10&limit=10', '/limit'],
    ['page[]=1', '/page[]'],
    ['foo=1', '/foo'],
    ['__proto__=1', '/__proto__'],
  ])('%s is 400', async ([query, pointer], { db }) => {
    const { errors } = problem(await request(createApp(db)).get(`/api/trades?${query}`), 400);
    expect(errors?.map((error) => error.pointer)).toEqual([pointer]);
  });

  test('every bad parameter is reported', async ({ db }) => {
    const { errors } = problem(await request(createApp(db)).get('/api/trades?page=0&foo=1'), 400);
    expect(errors?.map((error) => error.pointer)).toEqual(['/page', '/foo']);
  });
});

describe('BAT13, BI7: delete', () => {
  test('a deleted trade and its executions are gone, and another is kept', async ({ db }) => {
    await create(db, validTrade);
    await create(db, validTrade);
    const deleted = await remove(db, 1);
    expect(deleted.status).toBe(204);
    expect(deleted.text).toBe('');
    problem(await get(db, 1), 404);
    await expect(db.selectFrom('executions').select('tradeId').execute()).resolves.toEqual([
      { tradeId: 2 },
      { tradeId: 2 },
    ]);
    expect(problem(await remove(db, 1), 404).detail).toBe('No such trade');
  });

  test.for(['abc', '0', '01', '1e3'])('the id %s is 400, and nothing is deleted', async (id, { db }) => {
    await create(db, validTrade);
    problem(await remove(db, id), 400);
    await expect(rowCounts(db)).resolves.toEqual([1, 2]);
  });
});

describe('BAT13: get by id', () => {
  test.for(['999999', String(Number.MAX_SAFE_INTEGER)])('a missing id %s is 404', async (id, { db }) => {
    expect(problem(await get(db, id), 404).detail).toBe('No such trade');
  });

  // 9007199254740993 rounds to a safe-looking 9007199254740992.
  test.for(['abc', '0', '-1', '1.5', '1e3', '0x1', '%2B1', '%201', '1%20', '01', '9007199254740993', '1'.repeat(400)])(
    'the id %s is 400',
    async (id, { db }) => {
      await create(db, validTrade);
      const refusal = problem(await get(db, id), 400);
      expect(refusal.detail).toBe('Trade id must be a positive integer');
      expect(refusal.errors).toBeUndefined();
    },
  );
});

test.for<[string, string, string]>([
  ['the collection', '/api/trades', 'GET, POST'],
  ['a trade', '/api/trades/1', 'GET, DELETE'],
])('BAT15: a wrong method on %s is 405', async ([, path, allow], { db }) => {
  const response = await request(createApp(db)).put(path);
  problem(response, 405);
  expect(response.headers.allow).toBe(allow);
});
