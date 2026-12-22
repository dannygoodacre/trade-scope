// Measures both spike pages: keyboard-only entry, payload equality, axe, and gzip size.
// Usage: npm run build && npm run preview (in another shell) && npm run measure
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';

const BASE = 'http://localhost:4173';
const CHROME = process.env.CHROME ?? join(homedir(), '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');

// 4-execution long trade: expected gross P&L (180 + 85) − (150 + 80) = 35.00
const TRADE = [
  { side: 'b', price: '1.50', order: '100', filled: '100', time: '093000' },
  { side: 'b', price: '1.60', order: '50', filled: '50', time: '093100' },
  { side: 's', price: '1.80', order: '100', filled: '100', time: '094000' },
  { side: 's', price: '1.70', order: '50', filled: '50', time: '094500' },
];

const dist = 'dist';
const manifest = JSON.parse(readFileSync(join(dist, '.vite/manifest.json'), 'utf8'));
function pageSize(entry) {
  const seen = new Set();
  let raw = 0;
  let gz = 0;
  const walk = (key) => {
    const chunk = manifest[key];
    for (const f of [chunk.file, ...(chunk.css ?? [])]) {
      if (seen.has(f)) continue;
      seen.add(f);
      const buf = readFileSync(join(dist, f));
      raw += buf.length;
      gz += gzipSync(buf).length;
    }
    (chunk.imports ?? []).forEach(walk);
  };
  walk(entry);
  return { rawKB: +(raw / 1024).toFixed(1), gzipKB: +(gz / 1024).toFixed(1) };
}

async function measure(browser, name) {
  const context = await browser.newContext({ locale: 'en-GB', timezoneId: 'Europe/London' });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'assert' ? errors.push(m.text()) : null));
  page.on('response', (r) => (r.status() >= 400 ? errors.push(`${r.status()} ${r.url()}`) : null));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${BASE}/${name}.html`);
  await page.waitForSelector('[id^=row-]');

  let keys = 0;
  const press = async (k) => {
    keys++;
    await page.keyboard.press(k);
  };
  const type = async (text) => {
    for (const ch of text) await press(ch);
  };
  const activeRowField = () =>
    page.evaluate(() => {
      const el = document.activeElement?.closest('[id^=row-]');
      return el ? el.id.split('-').slice(2).join('-') : null;
    });
  const rowOfActive = () =>
    page.evaluate(() => document.activeElement?.closest('[id^=row-]')?.id.split('-')[1] ?? null);
  const tabTo = async (field) => {
    for (let i = 0; i < 12; i++) {
      if ((await activeRowField()) === field) return;
      await press('Tab');
    }
    throw new Error(`${name}: could not Tab to ${field}`);
  };

  // Start: focus row 1 side with one click (not counted as a keystroke).
  await page.locator('[id^=row-][id$=-side]').first().evaluate((el) => {
    (el.matches('input,button') ? el : el.querySelector('input:checked, input, button')).focus();
  });

  for (let i = 0; i < TRADE.length; i++) {
    const t = TRADE[i];
    if (i > 0) {
      const rowCount = await page.locator('[id$=-side]').count();
      if (i >= rowCount) {
        await press('Enter'); // on the last row's time input: adds a row and focuses its side
        await page.waitForFunction((n) => document.querySelectorAll('[id$=-side]').length === n, rowCount + 1);
        await page.waitForFunction(() => {
          const el = document.activeElement?.closest('[id^=row-]');
          const sides = [...document.querySelectorAll('[id$=-side]')];
          return el && el === sides.at(-1);
        });
      } else {
        const prevRow = await rowOfActive();
        for (let n = 0; n < 12 && ((await activeRowField()) !== 'side' || (await rowOfActive()) === prevRow); n++) {
          await press('Tab');
        }
      }
    }
    await press(t.side);
    await tabTo('price');
    await type(t.price);
    await tabTo('order');
    await type(t.order);
    await tabTo('filled');
    await type(t.filled);
    await tabTo('time');
    await type(t.time);
  }
  // Submit: Tab to the submit button and press Enter.
  for (let n = 0; n < 12; n++) {
    const isSubmit = await page.evaluate(() => document.activeElement?.getAttribute('type') === 'submit');
    if (isSubmit) break;
    await press('Tab');
  }
  await press('Enter');

  const got = await page.locator('[data-testid=payload]').textContent({ timeout: 3000 }).catch(() => null);
  if (got === null) {
    const values = await page.$$eval('input', (els) => els.map((e) => `${e.closest('[id^=row-]')?.id ?? e.id}=${e.value}`));
    throw new Error(`${name}: no payload after ${keys} keys.\nInputs: ${values.join(' | ')}\nPage:\n${await page.innerText('body')}`);
  }
  const payload = JSON.parse(got);
  const summary = await page.locator('aside, aside ~ *, body').first().innerText();
  const pnl = /Gross P&L\s*\n?\s*([+−-][\d.]+)/.exec(summary)?.[1] ?? null;

  // Show validation errors too, so axe checks the error state.
  const axeOk = await new AxeBuilder({ page }).analyze();
  await page.locator('[id$=-price]').first().evaluate((el) => {
    const input = el.matches('input') ? el : el.querySelector('input');
    input.focus();
  });
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Backspace');
  await page.locator('button[type=submit]').click();
  const axeErr = await new AxeBuilder({ page }).analyze();
  const focusedAfterError = await activeRowField();

  await context.close();
  return {
    name,
    keystrokes: keys,
    payload,
    pnl,
    focusedAfterError,
    axe: {
      valid: axeOk.violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes.slice(0, 4).map((n) => n.target.join(' ') + ' ' + (n.any[0]?.message ?? '')).join(' ; ')}`),
      withErrors: axeErr.violations.map((v) => `${v.id} (${v.nodes.length})`),
    },
    size: pageSize(`${name}.html`),
    consoleErrors: errors,
  };
}

// Run with LANG=en_GB.UTF-8: native time inputs take their 12/24h format from the OS locale.
const browser = await chromium.launch({ executablePath: CHROME });
const results = [];
for (const name of (process.env.PAGES ?? 'shadcn,mantine').split(',')) results.push(await measure(browser, name));
await browser.close();

const [a, b = a] = results.map((r) => ({ ...r }));
for (const r of results) delete r.payload;
console.log(JSON.stringify({ samePayload: JSON.stringify(a.payload) === JSON.stringify(b.payload), results }, null, 2));
