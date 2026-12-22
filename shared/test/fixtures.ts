import type { NewTrade } from '../src/index.ts';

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
