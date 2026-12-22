import type { NewTrade, Trade } from '../src/index.ts';

/** The "valid trade" of the acceptance tests. Override fields with a spread. */
export const validTrade: NewTrade = {
  symbol: 'AAPL',
  sector: 'Information Technology',
  date: '2025-07-03',
  volume: 1_000_000,
  float: 5_000_000,
  news: null,
  newsTime: null,
  executions: [
    { side: 'BUY', price: '1.50', order: 100, filled: 100, madeAt: '2025-07-03T09:30:00+00:00' },
    { side: 'SELL', price: '1.75', order: 100, filled: 100, madeAt: '2025-07-03T09:45:00+00:00' },
  ],
};

/** `validTrade` as the API returns it. */
export const savedTrade: Trade = {
  ...validTrade,
  id: 1,
  executions: [
    { id: 1, side: 'BUY', price: '1.50', order: 100, filled: 100, madeAt: '2025-07-03T09:30:00.000Z' },
    { id: 2, side: 'SELL', price: '1.75', order: 100, filled: 100, madeAt: '2025-07-03T09:45:00.000Z' },
  ],
  summary: { direction: 'LONG', shares: 100, avgEntryPrice: '1.5000', avgExitPrice: '1.7500', grossPnl: '25.00' },
};
