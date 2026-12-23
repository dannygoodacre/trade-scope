import type { Trade } from '@trade-scope/shared';

// en-US, not the browser's locale: prices and P&L always have a decimal point, and a locale that groups with one would
// make 1.000 mean two things on the same row.
export const formatCount = (n: number | bigint) => n.toLocaleString('en-US');

export const isZero = (decimal: string) => !/[1-9]/.test(decimal);

/**
 * `-1234.5000` becomes `−1,234.50`: zeros past the second place add nothing and push the decimal points out of line.
 * Never goes through a JS number, which would round a big or precise amount.
 */
export function formatPnl(grossPnl: string): string {
  const [whole = '', places = ''] = grossPnl.replace('-', '').split('.');
  const sign = isZero(grossPnl) ? '' : grossPnl.startsWith('-') ? '\u2212' : '+';
  return `${sign}${formatCount(BigInt(whole))}.${places.replace(/(?<=^\d\d+)0+$/, '')}`;
}

/** A calendar date. Parsed and shown in UTC, because in local time it would be the day before anywhere west of UTC. */
export const formatDate = (date: string) =>
  new Date(date).toLocaleDateString(undefined, { dateStyle: 'short', timeZone: 'UTC' });

/** How the UI names a trade to the user. */
export const tradeName = ({ symbol, date }: Trade) => `${symbol}, ${formatDate(date)}`;

/** FI6: local time as HH:mm:ss. en-GB, so the browser's locale can't bring in AM/PM or other digits. */
export const formatTime = (instant: string) => new Date(instant).toLocaleTimeString('en-GB');

/** An instant's own local date and time. News can be from an earlier day than its trade. */
export const formatDateTime = (instant: string) =>
  `${new Date(instant).toLocaleDateString(undefined, { dateStyle: 'short' })} ${formatTime(instant)}`;
