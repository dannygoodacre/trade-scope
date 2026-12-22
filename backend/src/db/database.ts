import type { SIDES } from '@trade-scope/shared';
import SQLite from 'better-sqlite3';
import { CamelCasePlugin, type Generated, Kysely, SqliteDialect } from 'kysely';
import { Migrator } from 'kysely/migration';
import { migrations } from './migrations.ts';

// Column names as CamelCasePlugin presents them: news_time is newsTime here.
export interface Database {
  trades: {
    id: Generated<number>;
    symbol: string;
    sector: string;
    date: string;
    volume: number;
    float: number;
    news: string | null;
    newsTime: string | null;
  };
  executions: {
    id: Generated<number>;
    tradeId: number;
    side: (typeof SIDES)[number];
    price: string;
    orderQty: number;
    filledQty: number;
    madeAt: string;
  };
}

/** Opens the SQLite database at `path` and migrates it to the current schema. Close it with `destroy()`. */
export async function openDatabase(path: string): Promise<Kysely<Database>> {
  const sqlite = new SQLite(path);
  // BI7: without this SQLite may ignore the foreign key and its cascade. It's per connection, and Kysely uses only this one.
  sqlite.pragma('foreign_keys = ON');
  const db = new Kysely<Database>({ dialect: new SqliteDialect({ database: sqlite }) });

  // Migrates without CamelCasePlugin, so it can never rename anything in a migration or in Kysely's own tables.
  const migrator = new Migrator({ db, provider: { getMigrations: () => Promise.resolve(migrations) } });
  const { error } = await migrator.migrateToLatest();
  if (error !== undefined) {
    // Closed directly: the driver only closes the file once it has run a query.
    sqlite.close();
    throw new Error('Database migration failed', { cause: error });
  }

  return db.withPlugin(new CamelCasePlugin());
}
