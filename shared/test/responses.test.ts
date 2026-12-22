import { describe, expect, test } from 'vitest';
import { createdTradeSchema, problemSchema, summariseTrade, tradePageSchema, tradeSchema } from '../src/index.ts';
import { savedTrade } from './fixtures.ts';

const [buy, sell] = savedTrade.executions;
const accepts = (fields: object) => tradeSchema.safeParse({ ...savedTrade, ...fields }).success;
const acceptsBuy = (fields: object) => accepts({ executions: [{ ...buy, ...fields }, sell] });
const acceptsSummary = (fields: object) => accepts({ summary: { ...savedTrade.summary, ...fields } });
const without = (key: string) => Object.fromEntries(Object.entries(savedTrade).filter(([k]) => k !== key));

describe('a trade', () => {
  test('is returned unchanged, with the summary summariseTrade gives', () => {
    expect(tradeSchema.parse(savedTrade)).toEqual(savedTrade);
    expect(summariseTrade(savedTrade.executions)).toEqual(savedTrade.summary);
  });

  test.each(Object.keys(savedTrade))('needs %s', (key) => {
    expect(tradeSchema.safeParse(without(key)).success).toBe(false);
  });

  test('has news and its time, or null', () => {
    expect(accepts({ news: 'Earnings beat', newsTime: '2025-07-02T20:00:00.000Z' })).toBe(true);
  });

  test.each(['2025-07-03T09:30:00+00:00', '2025-07-03T09:30:00Z', '2025-07-03T09:30:00.000', '2025-07-03'])(
    'has instants in UTC with milliseconds, not %s',
    (instant) => {
      expect(acceptsBuy({ madeAt: instant })).toBe(false);
      expect(accepts({ news: 'x', newsTime: instant })).toBe(false);
    },
  );

  test('rejects an unknown field at every level', () => {
    expect([accepts({ x: 1 }), acceptsBuy({ x: 1 }), acceptsSummary({ x: 1 })]).toEqual([false, false, false]);
  });

  test('is never normalised or coerced', () => {
    expect([accepts({ symbol: 'aapl' }), accepts({ id: '1' }), acceptsBuy({ price: 1.5 })]).toEqual([
      false,
      false,
      false,
    ]);
  });

  test('may break the cross-field write rules, which only apply to requests', () => {
    expect(acceptsBuy({ filled: 90, madeAt: '2999-01-01T00:00:00.000Z' })).toBe(true);
  });

  test('has a summary of plain decimal strings', () => {
    for (const grossPnl of ['-25.00', '0.125', '1.2345']) expect(acceptsSummary({ grossPnl })).toBe(true);
    for (const grossPnl of [25, '+25.00', '25', '1.23456']) expect(acceptsSummary({ grossPnl })).toBe(false);
    expect(acceptsSummary({ avgEntryPrice: '1.5' })).toBe(false);
    expect(acceptsSummary({ shares: 2 * Number.MAX_SAFE_INTEGER })).toBe(true);
  });
});

test("api.md's example list response parses", () => {
  const page = { trades: [savedTrade], totalItems: 0, totalPages: 0, currentPage: 1 };
  expect(tradePageSchema.parse(page)).toEqual(page);
  expect(tradePageSchema.safeParse({ ...page, trades: [] }).success).toBe(true);
  expect(tradePageSchema.safeParse({ ...page, currentPage: 0 }).success).toBe(false);
});

test('a created trade is only its id', () => {
  expect(createdTradeSchema.parse({ id: 7 })).toEqual({ id: 7 });
  expect(createdTradeSchema.safeParse({ id: 0 }).success).toBe(false);
});

describe('Problem Details', () => {
  // As written in api.md.
  const problem = {
    type: 'about:blank',
    title: 'Bad Request',
    status: 400,
    detail: '2 validation errors occurred.',
    instance: '/api/trades',
    errors: [{ pointer: '/executions/1/filled', message: "Filled can't be more than order" }],
  };

  test("api.md's example error parses", () => {
    expect(problemSchema.parse(problem)).toEqual(problem);
  });

  test('errors may be missing, and unknown members are ignored', () => {
    const { errors: _errors, ...plain } = problem;
    expect(problemSchema.parse({ ...plain, traceId: 'x' })).toEqual(plain);
  });

  test('a body without a title or status is not a problem', () => {
    expect(problemSchema.safeParse({ error: 'x' }).success).toBe(false);
  });
});
