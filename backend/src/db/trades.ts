import type { NewExecution, NewTrade } from '@trade-scope/shared';
import type { Kysely, Transaction } from 'kysely';
import type { Database } from './database.ts';

/** A trade as stored, under api.md's field names, without `summary` (BI8: it's never stored). */
export type StoredTrade = Omit<NewTrade, 'executions'> & { id: number; executions: (NewExecution & { id: number })[] };

// BI9 orders made_at as text, which is only chronological if every value has this one format: UTC, milliseconds, Z.
// Digits below a millisecond are dropped.
function toUtc(instant: string) {
  const utc = new Date(instant).toISOString();
  // An offset can push the first or last four-digit year into the six-digit form, which is a different format.
  if (utc.length !== 24) throw new RangeError('Time is outside the years 0000 to 9999 in UTC');
  return utc;
}

/** Stores a validated trade with its executions and returns the new id. */
export function createTrade(db: Kysely<Database>, { executions, newsTime, ...trade }: NewTrade): Promise<number> {
  // BI7: a failed execution insert must not leave a trade behind.
  return db.transaction().execute(async (trx) => {
    const { id } = await trx
      .insertInto('trades')
      .values({ ...trade, newsTime: newsTime === null ? null : toUtc(newsTime) })
      .returning('id')
      .executeTakeFirstOrThrow();
    // One row per statement: ids follow input order (BI9), and no trade is too big for SQLite's parameter limit.
    for (const { order, filled, madeAt, ...execution } of executions) {
      await trx
        .insertInto('executions')
        .values({ ...execution, tradeId: id, orderQty: order, filledQty: filled, madeAt: toUtc(madeAt) })
        .execute();
    }
    return id;
  });
}

// One query for all the trades' executions, however many trades there are.
async function withExecutions(trx: Transaction<Database>, trades: Omit<StoredTrade, 'executions'>[]) {
  const rows = await trx
    .selectFrom('executions')
    .select(['id', 'tradeId', 'side', 'price', 'orderQty as order', 'filledQty as filled', 'madeAt'])
    .where(
      'tradeId',
      'in',
      trades.map((trade) => trade.id),
    )
    // BI9
    .orderBy('madeAt')
    .orderBy('id')
    .execute();
  const byTrade = Map.groupBy(rows, (row) => row.tradeId);
  return trades.map((trade): StoredTrade => ({
    ...trade,
    executions: (byTrade.get(trade.id) ?? []).map(({ tradeId: _tradeId, ...execution }) => execution),
  }));
}

export function getTrade(db: Kysely<Database>, id: number): Promise<StoredTrade | undefined> {
  // One transaction, so a delete can't land between the two reads.
  return db.transaction().execute(async (trx) => {
    const trades = await trx.selectFrom('trades').selectAll().where('id', '=', id).execute();
    const [trade] = await withExecutions(trx, trades);
    return trade;
  });
}

/** One page of trades, and the number of trades in total. `page` and `limit` must already be validated. */
export function listTrades(db: Kysely<Database>, page: number, limit: number) {
  // BI9: the page and its count come from one read transaction.
  return db.transaction().execute(async (trx) => {
    const { total } = await trx
      .selectFrom('trades')
      .select((eb) => eb.fn.countAll<number>().as('total'))
      .executeTakeFirstOrThrow();
    const trades = await trx
      .selectFrom('trades')
      .selectAll()
      // BI9: id breaks ties between trades on one date, so paging is stable.
      .orderBy('date', 'desc')
      .orderBy('id', 'desc')
      .limit(limit)
      // SQLite rejects an offset too big for a 64-bit integer, and a huge page is only a page past the end.
      .offset(Math.min((page - 1) * limit, Number.MAX_SAFE_INTEGER))
      .execute();
    return { trades: await withExecutions(trx, trades), total };
  });
}

/** Deletes a trade and, by cascade, its executions. False if there was no such trade. */
export async function deleteTrade(db: Kysely<Database>, id: number): Promise<boolean> {
  // BI7: a single statement is its own transaction, cascade included.
  const { numDeletedRows } = await db.deleteFrom('trades').where('id', '=', id).executeTakeFirstOrThrow();
  return numDeletedRows > 0n;
}
