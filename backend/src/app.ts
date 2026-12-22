import express from 'express';
import type { Kysely } from 'kysely';
import type { Database } from './db/database.ts';
import { errorHandler, HttpError } from './errors.ts';

/** `api` holds the routes under `/api`; tests pass their own to exercise the JSON parsing and error handling. */
export function createApp(_db: Kysely<Database>, api = express.Router()) {
  const app = express();
  app.disable('x-powered-by');

  // shortcut: the default 100 kB body limit fits about 900 executions, raise it if a real trade gets a 413.
  app.use('/api', express.json(), api);

  // A wildcard rather than a bare `use`, so the router decodes the path and a badly encoded one is a 400, not a 404.
  app.use('/{*path}', () => {
    throw new HttpError(404, 'No such route');
  });
  app.use(errorHandler);
  return app;
}
