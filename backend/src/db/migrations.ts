import { type Kysely, sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Migrations are frozen history: never edit a released one, and never import app values into one.
// In code rather than a folder, so the same list works from .ts source and compiled .js.
export const migrations: Record<string, Migration> = {
  '0001_initial_schema': {
    // Kysely doesn't wrap SQLite migrations in a transaction, and a half-made schema would block every later start.
    up: (db: Kysely<unknown>) =>
      db.transaction().execute(async (trx) => {
        await sql`
          CREATE TABLE trades (
            id        INTEGER PRIMARY KEY AUTOINCREMENT,
            symbol    TEXT    NOT NULL,
            sector    TEXT    NOT NULL CHECK (sector IN ('Energy', 'Materials', 'Industrials',
                              'Consumer Discretionary', 'Consumer Staples', 'Health Care', 'Financials',
                              'Information Technology', 'Communication Services', 'Utilities', 'Real Estate', 'Other')),
            date      TEXT    NOT NULL,
            volume    INTEGER NOT NULL CHECK (volume > 0),
            float     INTEGER NOT NULL CHECK (float > 0),
            news      TEXT,
            news_time TEXT,
            CHECK ((news IS NULL) = (news_time IS NULL))
          ) STRICT
        `.execute(trx);
        await sql`CREATE INDEX trades_date_id ON trades (date DESC, id DESC)`.execute(trx);
        // BI7: the foreign key stops an execution existing without its trade, and the cascade deletes them together.
        await sql`
          CREATE TABLE executions (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            trade_id   INTEGER NOT NULL REFERENCES trades (id) ON DELETE CASCADE,
            side       TEXT    NOT NULL CHECK (side IN ('BUY', 'SELL')),
            price      TEXT    NOT NULL,
            order_qty  INTEGER NOT NULL CHECK (order_qty > 0),
            filled_qty INTEGER NOT NULL CHECK (filled_qty > 0 AND filled_qty <= order_qty),
            made_at    TEXT    NOT NULL
          ) STRICT
        `.execute(trx);
        await sql`CREATE INDEX executions_trade_id ON executions (trade_id)`.execute(trx);
      }),
  },
};
