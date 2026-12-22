import { createApp } from './app.ts';

// There's no auth, so listen on this machine only.
const HOST = '127.0.0.1';
const PORT = 3000;

createApp().listen(PORT, HOST, (error) => {
  if (error) throw error;
  console.log(`Listening on http://${HOST}:${PORT}`);
});
