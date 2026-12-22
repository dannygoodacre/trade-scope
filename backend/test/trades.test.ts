import type { NewExecution, NewTrade } from '@trade-scope/shared';
import { validTrade } from '@trade-scope/shared/fixtures';
import { sql } from 'kysely';
import { describe, expect } from 'vitest';
import { createTrade, deleteTrade, getTrade, listTrades } from '../src/db/trades.ts';
import { test } from './database.ts';

const execution = (madeAt: string, price = '1.50'): NewExecution => ({
  side: 'BUY',
  price,
  order: 100,
  filled: 100,
  madeAt,
});
// The database rejects filled > order, so this fails inside SQLite, part-way through a create.
const broken: NewTrade = {
  ...validTrade,
  executions: [execution('2025-07-03T09:30:00+00:00'), { ...execution('2025-07-03T09:31:00+00:00'), filled: 101 }],
};

const storedTimes = (trade: NewTrade) =>
  trade.executions.map((e, i) => ({ ...e, id: i + 1, madeAt: e.madeAt.replace('+00:00', '.000Z') }));

test.for<[string, NewTrade]>([
  ['without news', validTrade],
  [
    'with news',
    { ...validTrade, news: 'Earnings', newsTime: '2025-07-02T20:00:00+00:00', sector: 'Other', symbol: 'BRK.B' },
  ],
])('every field comes back, %s', async ([, trade], { db }) => {
  const id = await createTrade(db, trade);
  await expect(getTrade(db, id)).resolves.toStrictEqual({
    ...trade,
    id,
    newsTime: trade.newsTime?.replace('+00:00', '.000Z') ?? null,
    executions: storedTimes(trade),
  });
});

test('price comes back exactly as sent', async ({ db }) => {
  const prices = ['0001.5000', '0.4512', '123456789012345678.1234'];
  const id = await createTrade(db, {
    ...validTrade,
    executions: prices.map((price) => execution('2025-07-03T09:30:00+00:00', price)),
  });
  const trade = await getTrade(db, id);
  expect(trade?.executions.map((e) => e.price)).toEqual(prices);
});

test('stores times in UTC with milliseconds and Z, dropping anything finer', async ({ db }) => {
  await createTrade(db, {
    ...validTrade,
    news: 'Earnings',
    newsTime: '2025-07-03T00:15+01:00',
    executions: [
      execution('2025-07-03T00:30:00+01:00'),
      execution('2025-07-03T09:30:00.1239999-04:00'),
      execution('2025-07-03T09:30:00.5+00:00'),
    ],
  });
  const times = await db.selectFrom('executions').select('madeAt').orderBy('id').execute();
  expect(times.map((row) => row.madeAt)).toEqual([
    '2025-07-02T23:30:00.000Z',
    '2025-07-03T13:30:00.123Z',
    '2025-07-03T09:30:00.500Z',
  ]);
  await expect(db.selectFrom('trades').select('newsTime').execute()).resolves.toEqual([
    { newsTime: '2025-07-02T23:15:00.000Z' },
  ]);
});

// BI9: a six-digit year would break the ordering of made_at as text.
test.for(['0000-01-01T00:00:00+01:00', '9999-12-31T23:00:00-02:00'])('refuses to store %s', async (madeAt, { db }) => {
  await expect(createTrade(db, { ...validTrade, executions: [execution(madeAt)] })).rejects.toThrow(RangeError);
  await expect(listTrades(db, 1, 1)).resolves.toEqual({ trades: [], total: 0 });
});

// BI7: a trade is stored with all its executions or not at all.
test('a failed execution insert leaves nothing behind', async ({ db }) => {
  await expect(createTrade(db, broken)).rejects.toThrow('CHECK constraint failed');
  await expect(db.selectFrom('trades').selectAll().execute()).resolves.toEqual([]);
  await expect(db.selectFrom('executions').selectAll().execute()).resolves.toEqual([]);
});

// BI7: a deleted trade must not leave executions behind, and another trade must keep its own.
test('delete removes the trade and its executions, and reports a missing id', async ({ db }) => {
  const id = await createTrade(db, validTrade);
  const other = await createTrade(db, validTrade);

  await expect(deleteTrade(db, id)).resolves.toBe(true);
  await expect(getTrade(db, id)).resolves.toBeUndefined();
  await expect(db.selectFrom('executions').select('tradeId').execute()).resolves.toEqual([
    { tradeId: other },
    { tradeId: other },
  ]);
  await expect(deleteTrade(db, id)).resolves.toBe(false);
});

// A trade far past the 32766 bound parameters that one statement may have.
test('stores and reads a very large trade', async ({ db }) => {
  const executions = Array.from({ length: 10_000 }, () => execution('2025-07-03T09:30:00+00:00'));
  const id = await createTrade(db, { ...validTrade, executions });
  const trade = await getTrade(db, id);
  expect(trade?.executions).toHaveLength(10_000);
});

describe('BI9: stable ordering, so a page never repeats or skips', () => {
  test('trades by date then id, both descending, with each trade on exactly one page', async ({ db }) => {
    for (const date of ['2025-07-02', '2025-07-03', '2025-07-01', '2025-07-03', '2025-07-03']) {
      await createTrade(db, { ...validTrade, date });
    }
    const pages = await Promise.all([1, 2, 3].map((page) => listTrades(db, page, 2)));
    expect(pages.map((p) => p.trades.map((t) => t.id))).toEqual([[5, 4], [2, 1], [3]]);
    expect(pages.map((p) => p.total)).toEqual([5, 5, 5]);
    expect(pages.flatMap((p) => p.trades).every((t) => t.executions.length === 2)).toBe(true);
  });

  test('executions by madeAt then id, in a list and on their own', async ({ db }) => {
    const executions = [
      execution('2025-07-03T11:00:00+00:00', '1'),
      execution('2025-07-03T10:00:00+00:00', '2'),
      // The same instant as the one before, and earlier than it as text until converted.
      execution('2025-07-03T09:00:00-01:00', '3'),
      execution('2025-07-03T09:00:00+00:00', '4'),
    ];
    const id = await createTrade(db, { ...validTrade, executions });
    const prices = ['4', '2', '3', '1'];

    const trade = await getTrade(db, id);
    expect(trade?.executions.map((e) => e.price)).toEqual(prices);
    const { trades } = await listTrades(db, 1, 25);
    expect(trades[0]?.executions.map((e) => e.price)).toEqual(prices);
  });
});

test.for([2, 99, Number.MAX_SAFE_INTEGER, 1e300])(
  'page %s, past the end, is empty with the right total',
  async (page, { db }) => {
    await createTrade(db, validTrade);
    await expect(listTrades(db, page, 100)).resolves.toEqual({ trades: [], total: 1 });
  },
);

// Everything shares one SQLite connection, so overlapping calls must not run inside each other's transactions.
test('concurrent creates, reads, lists and deletes', async ({ db }) => {
  const first = await createTrade(db, validTrade);
  const calls = Array.from({ length: 20 }, (_, i) => ({
    create: createTrade(db, i % 5 === 0 ? broken : validTrade),
    list: listTrades(db, 1, 100),
    get: getTrade(db, first),
  }));
  const removed = deleteTrade(db, first);

  const created = await Promise.allSettled(calls.map((c) => c.create));
  expect(created.filter((r) => r.status === 'rejected')).toHaveLength(4);
  for (const { list, get } of calls) {
    const { trades, total } = await list;
    // BI9: a count from outside the list's transaction would disagree with the rows.
    expect(trades).toHaveLength(total);
    // BI7: no list or read sees part of a trade.
    expect(trades.every((t) => t.executions.length === 2)).toBe(true);
    expect((await get)?.executions).toHaveLength(2);
  }
  await expect(removed).resolves.toBe(true);
  await expect(listTrades(db, 1, 100)).resolves.toMatchObject({ total: 16 });
  const { rows } = await sql<{ count: number }>`select count(*) as count from executions`.execute(db);
  expect(rows).toEqual([{ count: 32 }]);
});
