import { createApp } from './app.ts';
import { openDatabase } from './db/database.ts';

// There's no auth, so listen on this machine only.
const HOST = '127.0.0.1';
const PORT = 3000;

// shortcut: only DATABASE_PATH is configurable and there's no shutdown handling, until #23 adds both.
const databasePath = process.env.DATABASE_PATH;
if (!databasePath) {
  console.error('DATABASE_PATH is required: set it to the path of the SQLite database file.');
  process.exit(1);
}

createApp(await openDatabase(databasePath)).listen(PORT, HOST, (error) => {
  if (error) throw error;
  console.log(`Listening on http://${HOST}:${PORT}`);
});
