// Shared by both spike UIs so the comparison is UI-only. Mirrors API spec §2.2–2.4 and INV-1…INV-4.
import Big from 'big.js';
import { z } from 'zod';

export const SIDES = ['BUY', 'SELL'] as const;
export type Side = (typeof SIDES)[number];

/** One editable row; inputs stay strings so nothing passes through a float. */
export interface Row {
  key: number;
  side: Side;
  price: string;
  order: string;
  filled: string;
  time: string; // HH:mm:ss local
}

export type RowField = 'side' | 'price' | 'order' | 'filled' | 'time';

const PRICE = /^\d+(\.\d+)?$/;
const toInt = (s: string) => (s.trim() === '' ? Number.NaN : Number(s));

const qty = z.number({ error: 'Required' }).int('Whole shares only').positive('Must be more than 0');

const ExecutionSchema = z
  .object({
    side: z.enum(SIDES),
    price: z.string().refine((p) => PRICE.test(p) && new Big(p).gt(0), 'Enter a price above 0, e.g. 1.50'),
    order: qty,
    filled: qty,
    time: z.string().regex(/^\d{2}:\d{2}:\d{2}$/, 'Enter a time'),
  })
  .refine((e) => !(Number.isFinite(e.filled) && Number.isFinite(e.order)) || e.filled <= e.order, {
    path: ['filled'],
    message: 'Filled can’t be more than order',
  });

const TradeSchema = z
  .array(ExecutionSchema)
  .min(2, 'Add at least two executions')
  .superRefine((rows, ctx) => {
    const sides = new Set(rows.map((r) => r.side));
    if (!sides.has('BUY') || !sides.has('SELL')) {
      ctx.addIssue({ code: 'custom', message: 'Needs at least one BUY and one SELL' });
      return;
    }
    const net = rows.reduce((n, r) => n + (r.side === 'BUY' ? r.filled : -r.filled), 0);
    if (Number.isFinite(net) && net !== 0) {
      ctx.addIssue({ code: 'custom', message: `Trade isn’t closed: net position ${net > 0 ? '+' : ''}${net} shares` });
    }
  });

export interface ValidationResult {
  field: Record<string, string>; // key `${rowIndex}.${field}`
  trade: string[];
}

const parseRows = (rows: Row[]) =>
  rows.map((r) => ({ side: r.side, price: r.price.trim(), order: toInt(r.order), filled: toInt(r.filled), time: r.time }));

export function validate(rows: Row[]): ValidationResult {
  const result = TradeSchema.safeParse(parseRows(rows));
  const out: ValidationResult = { field: {}, trade: [] };
  if (result.success) return out;
  for (const issue of result.error.issues) {
    if (issue.path.length >= 2) {
      const key = `${String(issue.path[0])}.${String(issue.path[1])}`;
      out.field[key] ??= issue.message;
    } else {
      out.trade.push(issue.message);
    }
  }
  return out;
}

/** ISO 8601 with the browser's local offset for that date and time (API §2.3). */
export function toLocalIso(date: string, time: string): string {
  const offsetMin = -new Date(`${date}T${time}`).getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `${date}T${time}${sign}${hh}:${mm}`;
}

export interface Summary {
  bought: number;
  sold: number;
  net: number;
  direction?: 'LONG' | 'SHORT';
  avgEntry?: string;
  avgExit?: string;
  grossPnl?: string;
}

/** Live summary (API §2.4). P&L only once the trade is closed and every price is valid. */
export function summarise(rows: Row[]): Summary {
  const parsed = parseRows(rows);
  const qtyOf = (side: Side) =>
    parsed.filter((r) => r.side === side && Number.isInteger(r.filled) && r.filled > 0).reduce((n, r) => n + r.filled, 0);
  const bought = qtyOf('BUY');
  const sold = qtyOf('SELL');
  const s: Summary = { bought, sold, net: bought - sold };

  const valid = parsed.filter((r) => Number.isInteger(r.filled) && r.filled > 0 && PRICE.test(r.price));
  if (valid.length !== parsed.length || s.net !== 0 || bought === 0) return s;

  const first = valid
    .map((r, i) => ({ r, i }))
    .sort((a, b) => (a.r.time || '99').localeCompare(b.r.time || '99') || a.i - b.i)[0].r;
  s.direction = first.side === 'BUY' ? 'LONG' : 'SHORT';

  const notional = (side: Side) =>
    valid.filter((r) => r.side === side).reduce((sum, r) => sum.plus(new Big(r.price).times(r.filled)), new Big(0));
  const buys = notional('BUY');
  const sells = notional('SELL');
  const avg = (n: Big) => n.div(bought).round(4, Big.roundHalfUp).toFixed(4);
  s.avgEntry = avg(s.direction === 'LONG' ? buys : sells);
  s.avgExit = avg(s.direction === 'LONG' ? sells : buys);
  const dp = Math.max(2, ...valid.map((r) => r.price.split('.')[1]?.length ?? 0));
  s.grossPnl = sells.minus(buys).toFixed(dp);
  return s;
}

// Self-check of the spec's worked example (API §2.4); throws on import if the maths is wrong.
{
  const ex = summarise([
    { key: 1, side: 'BUY', price: '1.50', order: '100', filled: '100', time: '09:30:00' },
    { key: 2, side: 'SELL', price: '1.80', order: '60', filled: '60', time: '09:40:00' },
    { key: 3, side: 'SELL', price: '1.70', order: '40', filled: '40', time: '09:45:00' },
  ]);
  console.assert(
    ex.direction === 'LONG' && ex.avgEntry === '1.5000' && ex.avgExit === '1.7600' && ex.grossPnl === '26.00',
    'summarise() worked example failed',
    ex,
  );
}
