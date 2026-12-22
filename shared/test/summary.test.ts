import Big from 'big.js';
import { describe, expect, test } from 'vitest';
import { summariseTrade, type NewExecution, type Side } from '../src/index.ts';
import { validTrade } from './fixtures.ts';

const fill = (side: Side, price: string, filled = 100, madeAt = '2025-07-03T09:30:00+00:00') => ({
  side,
  price,
  filled,
  order: filled,
  madeAt,
});
/** A LONG round trip of one BUY and one SELL. */
const trip = (buy: string, sell: string, shares = 100) =>
  summariseTrade([fill('BUY', buy, shares), fill('SELL', sell, shares)]);

describe('BAT14: summary', () => {
  test('the valid trade is LONG', () => {
    expect(summariseTrade(validTrade.executions)).toEqual({
      direction: 'LONG',
      shares: 100,
      avgEntryPrice: '1.5000',
      avgExitPrice: '1.7500',
      grossPnl: '25.00',
    });
  });

  test('a SHORT trade', () => {
    expect(summariseTrade([fill('SELL', '2.00'), fill('BUY', '1.80')])).toEqual({
      direction: 'SHORT',
      shares: 100,
      avgEntryPrice: '2.0000',
      avgExitPrice: '1.8000',
      grossPnl: '20.00',
    });
  });

  test('a losing trade', () => {
    expect(trip('1.75', '1.50').grossPnl).toBe('-25.00');
  });
});

describe('BAT16: shared rules', () => {
  test('the worked example, as sent and as returned', () => {
    const sent = [
      fill('BUY', '1.50', 100, '2025-07-03T14:30:00+01:00'),
      fill('SELL', '1.80', 60, '2025-07-03T14:31:00+01:00'),
      fill('SELL', '1.70', 40, '2025-07-03T14:32:00+01:00'),
    ];
    const returned = sent.map((e, id) => ({ ...e, id, madeAt: new Date(e.madeAt).toISOString() }));
    for (const executions of [sent, returned, sent.toReversed()]) {
      expect(summariseTrade(executions)).toEqual({
        direction: 'LONG',
        shares: 100,
        avgEntryPrice: '1.5000',
        avgExitPrice: '1.7600',
        grossPnl: '26.00',
      });
    }
  });

  test('0.1 x 3 and 0.2 x 3 are exact', () => {
    expect(trip('0.1', '0.2', 3)).toMatchObject({
      avgEntryPrice: '0.1000',
      avgExitPrice: '0.2000',
      grossPnl: '0.30',
    });
  });

  test.each([
    ['an exact tie', 1, 1, '1.0001'],
    ['just above a tie', 10_001, 10_000, '1.0001'],
    ['just below a tie', 10_000, 10_001, '1.0000'],
    // Rounding to big.js's default 20 places first would make this a tie, and then round it up.
    ['below a tie by less than 1e-20', 8e15, 8e15 + 1, '1.0000'],
  ])('averages round half-up once: %s', (_, high, low, average) => {
    const summary = summariseTrade([
      fill('BUY', '1.0001', high),
      fill('BUY', '1.0000', low),
      fill('SELL', '1.0001', high),
      fill('SELL', '1.0000', low),
    ]);
    expect([summary.avgEntryPrice, summary.avgExitPrice]).toEqual([average, average]);
  });

  test('the same madeAt takes its direction from input order', () => {
    const [buy, sell] = [fill('BUY', '1.00'), fill('SELL', '1.00')];
    expect(summariseTrade([buy, sell]).direction).toBe('LONG');
    expect(summariseTrade([sell, buy]).direction).toBe('SHORT');
  });
});

test('direction compares instants, not strings', () => {
  const executions: NewExecution[] = [
    fill('BUY', '1.00', 1, '2025-07-03T10:00:00+00:00'),
    fill('SELL', '1.00', 1, '2025-07-03T11:00:00+02:00'), // 09:00 UTC
  ];
  expect(summariseTrade(executions).direction).toBe('SHORT');
});

test.each([
  ['1.5', '1.75', '25.00'],
  ['1', '2', '100.00'],
  ['0.451', '0.452', '0.100'],
  ['0.4512', '0.4512', '0.0000'],
  ['1.5000', '1.75', '25.0000'],
  ['1.00', '1.00', '0.00'],
])('grossPnl of %s to %s has the places of the most precise price', (buy, sell, grossPnl) => {
  expect(trip(buy, sell).grossPnl).toBe(grossPnl);
});

test('very large and very small values are written in full', () => {
  expect(trip('1', '1000000000000000', 1e9).grossPnl).toBe('999999999999999000000000.00');
  expect(trip('0.0001', '0.0002', 1)).toMatchObject({ avgEntryPrice: '0.0001', grossPnl: '0.0001' });
});

test("the global Big settings don't change the result", () => {
  const { DP, RM } = Big;
  Object.assign(Big, { DP: 0, RM: Big.roundDown });
  try {
    expect(trip('1.2345', '2').avgEntryPrice).toBe('1.2345');
  } finally {
    Object.assign(Big, { DP, RM });
  }
});

test.each([[[]], [[fill('BUY', '1')]], [[fill('SELL', '1')]]])('throws without both sides: %j', (executions) => {
  expect(() => summariseTrade(executions)).toThrow('at least one BUY and one SELL');
});

test('agrees with BigInt arithmetic on random trades', () => {
  let seed = 1;
  const random = (max: number) => (seed = (seed * 48_271) % 2_147_483_647) % max;
  /** An integer count of 10^-places, as a decimal. */
  const decimal = (n: bigint, places: number) => {
    const digits = String(n < 0n ? -n : n).padStart(places + 1, '0');
    return `${n < 0n ? '-' : ''}${digits.slice(0, -places)}.${digits.slice(-places)}`;
  };

  for (let run = 0; run < 3000; run++) {
    const totals = { BUY: { shares: 0n, value: 0n }, SELL: { shares: 0n, value: 0n } };
    let places = 2;
    const executions = Array.from({ length: 2 + random(5) }, (_, i) => {
      const side: Side = i === 0 ? 'BUY' : i === 1 ? 'SELL' : random(2) ? 'BUY' : 'SELL';
      const dp = random(5);
      const units = BigInt(1 + random(1_000_000));
      const filled = 1 + random(random(2) ? 10 : 100_000);
      places = Math.max(places, dp);
      totals[side].shares += BigInt(filled);
      totals[side].value += units * 10n ** BigInt(4 - dp) * BigInt(filled); // in 10^-4
      return fill(side, dp ? decimal(units, dp) : String(units), filled);
    });
    const { BUY, SELL } = totals;
    const average = ({ shares, value }: typeof BUY) => decimal((2n * value + shares) / (2n * shares), 4);

    // Every madeAt is the same, so the BUY at index 0 opens. The trade needn't be closed to check the sums.
    expect(summariseTrade(executions)).toEqual({
      direction: 'LONG',
      shares: Number(BUY.shares),
      avgEntryPrice: average(BUY),
      avgExitPrice: average(SELL),
      grossPnl: decimal((SELL.value - BUY.value) / 10n ** BigInt(4 - places), places),
    });
  }
});
