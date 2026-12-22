import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import SQLite from 'better-sqlite3';
import { type Kysely, sql } from 'kysely';
import { describe, expect, onTestFinished } from 'vitest';
import { type Database, openDatabase } from '../src/db/database.ts';
import { test } from './database.ts';

const trade = {
  id: 1,
  symbol: 'AAPL',
  sector: 'Information Technology',
  date: '2025-07-03',
  volume: 1000000,
  float: 5000000,
  news: null,
  news_time: null,
};
const execution = {
  trade_id: 1,
  side: 'BUY',
  price: '1.50',
  order_qty: 100,
  filled_qty: 100,
  made_at: '2025-07-03T09:30:00.000Z',
};

// Raw SQL, so the table types can't stop a bad row from reaching the database.
function insert(db: Kysely<Database>, table: keyof Database, row: Record<string, unknown>) {
  const columns = sql.join(Object.keys(row).map((column) => sql.ref(column)));
  return sql`insert into ${sql.table(table)} (${columns}) values (${sql.join(Object.values(row))})`.execute(db);
}

async function schema(db: Kysely<Database>) {
  const { rows } = await sql`select type, name, sql from sqlite_master order by name`.execute(db);
  const applied = await sql`select * from kysely_migration`.execute(db);
  return { rows, applied: applied.rows };
}

function tempFile() {
  const directory = mkdtempSync(join(tmpdir(), 'trade-scope-'));
  onTestFinished(() => rmSync(directory, { recursive: true }));
  return join(directory, 'trades.db');
}

test('accepts good rows, under the camel-case names', async ({ db }) => {
  await insert(db, 'trades', trade);
  await insert(db, 'trades', { ...trade, id: 2, news: 'Earnings', news_time: '2025-07-02T20:00:00.000Z' });
  await insert(db, 'executions', execution);
  await insert(db, 'executions', { ...execution, side: 'SELL', filled_qty: 1 });

  const row = await db.selectFrom('executions').select(['tradeId', 'orderQty', 'filledQty']).executeTakeFirst();
  expect(row).toEqual({ tradeId: 1, orderQty: 100, filledQty: 100 });
});

describe('rejects a bad trade', () => {
  test.for<[string, Record<string, unknown>]>([
    ['unknown sector', { sector: 'Technology' }],
    ['zero volume', { volume: 0 }],
    ['zero float', { float: 0 }],
    ['news without a time', { news: 'Earnings' }],
    ['a time without news', { news_time: '2025-07-02T20:00:00.000Z' }],
  ])('%s', async ([, bad], { db }) => {
    await expect(insert(db, 'trades', { ...trade, ...bad })).rejects.toThrow('CHECK constraint failed');
  });

  test.for(['symbol', 'sector', 'date', 'volume', 'float'])('null %s', async (column, { db }) => {
    await expect(insert(db, 'trades', { ...trade, [column]: null })).rejects.toThrow('NOT NULL constraint failed');
  });
});

// STRICT tables: without it, SQLite stores these as they are.
test.for<[keyof Database, string, unknown]>([
  ['trades', 'volume', 1.5],
  ['trades', 'float', 'abc'],
  ['executions', 'order_qty', 100.5],
  ['executions', 'filled_qty', 'abc'],
])('rejects a wrong type in %s.%s', async ([table, column, value], { db }) => {
  if (table === 'executions') await insert(db, 'trades', trade);
  const row = table === 'trades' ? trade : execution;
  await expect(insert(db, table, { ...row, [column]: value })).rejects.toThrow('value in INTEGER column');
});

describe('rejects a bad execution', () => {
  test.for<[string, Record<string, unknown>]>([
    ['unknown side', { side: 'buy' }],
    ['zero order', { order_qty: 0 }],
    ['zero filled', { filled_qty: 0 }],
    ['filled above order', { filled_qty: 101 }],
  ])('%s', async ([, bad], { db }) => {
    await insert(db, 'trades', trade);
    await expect(insert(db, 'executions', { ...execution, ...bad })).rejects.toThrow('CHECK constraint failed');
  });

  test.for(Object.keys(execution))('null %s', async (column, { db }) => {
    await insert(db, 'trades', trade);
    await expect(insert(db, 'executions', { ...execution, [column]: null })).rejects.toThrow(
      'NOT NULL constraint failed',
    );
  });

  // BI7: no execution exists without its trade.
  test('missing trade', async ({ db }) => {
    await expect(insert(db, 'executions', execution)).rejects.toThrow('FOREIGN KEY constraint failed');
  });
});

// BI7: deleting a trade must not leave its executions behind.
test('deleting a trade deletes its executions', async ({ db }) => {
  await insert(db, 'trades', trade);
  await insert(db, 'executions', execution);
  await db.deleteFrom('trades').where('id', '=', 1).execute();
  await expect(db.selectFrom('executions').selectAll().execute()).resolves.toEqual([]);
});

test('reopening a file database keeps its data and does not migrate again', async () => {
  const path = tempFile();
  const first = await openDatabase(path);
  await insert(first, 'trades', trade);
  await insert(first, 'executions', execution);
  const before = await schema(first);
  await first.destroy();

  const second = await openDatabase(path);
  onTestFinished(() => second.destroy());
  expect(await schema(second)).toEqual(before);
  await expect(second.selectFrom('trades').select('id').execute()).resolves.toEqual([{ id: 1 }]);
  await expect(second.selectFrom('executions').select('tradeId').execute()).resolves.toEqual([{ tradeId: 1 }]);
});

test('a failed migration rejects and leaves no partial schema', async () => {
  const path = tempFile();
  const sqlite = new SQLite(path);
  onTestFinished(() => void sqlite.close());
  // Clashes with the migration's second table, after it has already created the first.
  sqlite.exec('create table executions (id integer)');

  await expect(openDatabase(path)).rejects.toThrow('Database migration failed');
  expect(sqlite.prepare(`select name from sqlite_master where name like 'trades%'`).all()).toEqual([]);
});
