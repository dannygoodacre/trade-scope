import { test as base } from 'vitest';
import { openDatabase } from '../src/db/database.ts';

/** `test` with a `db` fixture: a fresh in-memory database per test, built by the real migrations. */
// eslint-disable-next-line no-empty-pattern -- Vitest reads a fixture's dependencies from this pattern, so it must be destructured
export const test = base.extend('db', async ({}, { onCleanup }) => {
  const db = await openDatabase(':memory:');
  onCleanup(() => db.destroy());
  return db;
});
