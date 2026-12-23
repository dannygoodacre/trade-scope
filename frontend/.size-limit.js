/// <reference types="node" />
import { readFileSync } from 'node:fs';

// FI7: only what index.html loads (the entry script, its modulepreloads and the stylesheet), so chunks loaded on demand
// don't use up the first page's budget. Without a build, reading it throws, which fails the check.
const html = readFileSync(new URL('dist/index.html', import.meta.url), 'utf8');
const path = Array.from(html.matchAll(/(?:src|href)="\/([^"]+\.(?:js|css))"/g), ([, file]) => `dist/${file}`);
// Or a change in how Vite writes the page could quietly leave one out.
for (const type of ['.js', '.css']) {
  if (!path.some((file) => file.endsWith(type))) throw new Error(`dist/index.html loads no ${type} file`);
}

// One entry, so the JS and CSS share one total.
export default [{ name: 'First route, JS + CSS', path, gzip: true, limit: '180 kB' }];
