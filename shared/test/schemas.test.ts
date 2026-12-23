import { describe, expect, test } from 'vitest';
import { newTradeSchema, SECTORS } from '../src/index.ts';
import { validTrade } from './fixtures.ts';

const NOW = new Date('2025-07-10T12:00:00Z');
const [buy, sell] = validTrade.executions as [
  (typeof validTrade.executions)[number],
  (typeof validTrade.executions)[number],
];

/** Every issue as `pointer: message`. Empty means the trade was accepted. */
const issues = (trade: unknown, now = NOW) =>
  newTradeSchema(now)
    .safeParse(trade)
    .error?.issues.map((i) => `/${i.path.join('/')}: ${i.message}`) ?? [];
const pointers = (trade: unknown, now = NOW) => issues(trade, now).map((i) => i.split(':')[0]);

const withTrade = (fields: object) => ({ ...validTrade, ...fields });
/** The valid trade with fields of its first execution (the BUY) replaced. */
const withBuy = (fields: object) => withTrade({ executions: [{ ...buy, ...fields }, sell] });
const at = (date: string, ...times: string[]) =>
  withTrade({ date, executions: times.map((madeAt, i) => ({ ...(i === 0 ? buy : sell), madeAt })) });

test('the valid trade is accepted unchanged', () => {
  expect(newTradeSchema(NOW).parse(validTrade)).toEqual(validTrade);
});

describe('BI6: text is normalised, and nothing is coerced', () => {
  test('symbol is trimmed and upper-cased', () => {
    expect(newTradeSchema(NOW).parse(withTrade({ symbol: ' aapl ' })).symbol).toBe('AAPL');
  });

  test.each(['A', 'BRK.B', 'BF-B', '0700', 'ABCDEFGHIJ', ' ABCDEFGHIJ '])('symbol %j is accepted', (symbol) => {
    expect(issues(withTrade({ symbol }))).toEqual([]);
  });

  test.each(['', '   ', 'ABCDEFGHIJK', 'A B', 'A_B', 'A\nB', 'É', 5, null])('symbol %j is rejected', (symbol) => {
    expect(pointers(withTrade({ symbol }))).toEqual(['/symbol']);
  });

  test('the sectors are the 11 GICS sectors and Other', () => {
    expect(SECTORS).toHaveLength(12);
    for (const sector of SECTORS) expect(issues(withTrade({ sector }))).toEqual([]);
  });

  test.each(['Technology', 'information technology', ' Energy', '', null])('sector %j is rejected', (sector) => {
    expect(pointers(withTrade({ sector }))).toEqual(['/sector']);
  });

  test('news is trimmed before its length is checked', () => {
    const newsTime = '2025-07-03T08:00:00+00:00';
    const news = 'x'.repeat(2000);
    expect(newTradeSchema(NOW).parse(withTrade({ news: ` ${news}\n`, newsTime })).news).toBe(news);
    expect(issues(withTrade({ news: 'x', newsTime }))).toEqual([]);
    for (const bad of [`${news}x`, '', ' \n ', 5]) {
      expect(pointers(withTrade({ news: bad, newsTime }))).toEqual(['/news']);
    }
  });

  test.each(['volume', 'float'])('%s is a positive whole number', (field) => {
    for (const good of [1, Number.MAX_SAFE_INTEGER]) expect(issues(withTrade({ [field]: good }))).toEqual([]);
    for (const bad of [0, -1, 1.5, '5', true, null, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(pointers(withTrade({ [field]: bad }))).toEqual([`/${field}`]);
    }
  });

  test.each(['2024-02-29', '2000-02-29'])('leap day %s is a real date', (date) => {
    expect(issues(at(date, `${date}T09:30:00+00:00`, `${date}T09:45:00+00:00`))).toEqual([]);
  });

  test.each(['2025-02-29', '2025-02-30', '1900-02-29', '2025-04-31', '2025-13-01', '2025-7-3', '03/07/2025', 20250703])(
    'date %j is rejected',
    (date) => {
      expect(pointers(withTrade({ date }))).toEqual(['/date']);
    },
  );

  test('an unknown field is rejected at its own path, at both levels', () => {
    expect(issues(withTrade({ id: 1, summary: {} }))).toEqual(['/id: Unknown field', '/summary: Unknown field']);
    expect(pointers(withBuy({ id: 1 }))).toEqual(['/executions/0/id']);
    // JSON.parse makes `__proto__` an ordinary field, which a spread or a lookup can miss.
    const body: unknown = JSON.parse(JSON.stringify(validTrade).replace('{', '{"__proto__":1,'));
    expect(pointers(body)).toEqual(['/__proto__']);
  });

  test('every missing required field is reported at its own path', () => {
    expect(pointers({})).toEqual(['/symbol', '/sector', '/date', '/volume', '/float', '/executions']);
    expect(pointers(withTrade({ executions: [{}, sell] }))).toEqual(
      Object.keys(buy).map((key) => `/executions/0/${key}`),
    );
  });

  test.each([null, undefined, 'trade', 5, []])('a body of %j is rejected without crashing', (body) => {
    expect(issues(body)).toEqual(['/: Must be an object']);
  });
});

describe('BI1: at least 2 executions, with a BUY and a SELL', () => {
  test.each([[[]], [[buy]]])('fewer than 2 executions gives one error', (executions) => {
    expect(issues(withTrade({ executions }))).toEqual(['/executions: A trade needs at least 2 executions']);
  });

  test.each([[[buy, buy]], [[sell, sell]]])('one side only is rejected', (executions) => {
    expect(issues(withTrade({ executions }))).toEqual(['/executions: A trade needs at least one BUY and one SELL']);
  });

  test('a short trade may start with a SELL', () => {
    expect(issues(withTrade({ executions: [sell, buy] }))).toEqual([]);
  });

  test.each([0, 'buy', '', null])('side %j is rejected', (side) => {
    expect(pointers(withBuy({ side }))).toEqual(['/executions/0/side']);
  });

  test.each([null, 'x', {}])('executions %j is rejected', (executions) => {
    expect(pointers(withTrade({ executions }))).toEqual(['/executions']);
  });

  test('an execution that is not an object is rejected', () => {
    expect(pointers(withTrade({ executions: [null, sell] }))).toEqual(['/executions/0']);
  });
});

describe('BI2: the trade is closed', () => {
  test.each([90, 99, 101])('BUY 100 and SELL %d is rejected', (filled) => {
    expect(issues(withTrade({ executions: [buy, { ...sell, order: 200, filled }] }))).toEqual([
      "/executions: The trade isn't closed: shares bought and sold must be equal",
    ]);
  });

  test('fills are summed per side', () => {
    const executions = [buy, { ...sell, filled: 60 }, { ...sell, filled: 40 }];
    expect(issues(withTrade({ executions }))).toEqual([]);
  });

  test('one share still counts when the sums are too big for a float', () => {
    const big = Number.MAX_SAFE_INTEGER;
    const fill = (execution: object, filled: number) => ({ ...execution, order: filled, filled });
    // 2^53 + 1 bought and 2^53 sold: equal as floats.
    const executions = [fill(buy, big), fill(buy, 2), fill(sell, big), fill(sell, 1)];
    expect(pointers(withTrade({ executions }))).toEqual(['/executions']);
  });
});

describe('BI3: quantities and price', () => {
  test('filled may equal order or be less, but not more', () => {
    expect(issues(withBuy({ order: 101 }))).toEqual([]);
    expect(issues(withBuy({ order: 99 }))).toEqual(["/executions/0/filled: Filled can't be more than order"]);
  });

  test.each(['order', 'filled'])('%s is a positive whole number', (field) => {
    for (const bad of [0, -1, 10.5, '100', true, null, Number.MAX_SAFE_INTEGER + 1]) {
      expect(pointers(withBuy({ [field]: bad }))).toEqual([`/executions/0/${field}`]);
    }
  });

  test.each(['1', '1.5', '0.4512', '0.0001', '10', '007.10', '99999999999999999999.9999'])(
    'price %j is accepted as typed',
    (price) => {
      expect(newTradeSchema(NOW).parse(withBuy({ price })).executions[0]?.price).toBe(price);
    },
  );

  test.each([
    '0',
    '00',
    '0.0',
    '0.0000',
    '0.00001',
    '1.23456',
    '1.2.3',
    '1.',
    '.5',
    '-1',
    '+1',
    '1e3',
    ' 1',
    '1\n',
    '',
  ])('price %j is rejected with one error', (price) => {
    expect(pointers(withBuy({ price }))).toEqual(['/executions/0/price']);
  });

  test('a number is not a price, because it has been through a float', () => {
    expect(pointers(withBuy({ price: 1.5 }))).toEqual(['/executions/0/price']);
  });
});

describe("BI4: executions are on the trade's local date and not in the future", () => {
  test.each([
    ['ahead of UTC, where the UTC date is the day before', '2025-07-03T00:30:00+01:00', '2025-07-03T09:00:00+01:00'],
    ['behind UTC, where the UTC date is the day after', '2025-07-03T19:15:00-05:00', '2025-07-03T23:59:59-05:00'],
    ['at the largest real offsets', '2025-07-03T00:00:00+14:00', '2025-07-03T23:59:59.999-12:00'],
  ])('the date as sent is what counts: %s', (_, first, second) => {
    expect(issues(at('2025-07-03', first, second))).toEqual([]);
  });

  test.each([
    ['2025-07-04T00:00:00+01:00', 'its UTC date matches'],
    ['2025-07-02T23:59:59-05:00', 'its UTC date matches'],
    ['2025-07-04T09:30:00+00:00', 'the day after'],
    ['2025-07-02T09:30:00+00:00', 'the day before'],
  ])('%s is rejected on 2025-07-03 (%s)', (madeAt) => {
    expect(issues(withBuy({ madeAt }))).toEqual(["/executions/0/madeAt: Must be on the trade's date"]);
  });

  test.each(['+00:00', '+09:00', '-05:00'])('an execution may be at now but not after it, sent with %s', (offset) => {
    const trade = at('2025-07-03', `2025-07-03T12:00:00${offset}`, `2025-07-03T12:00:00.001${offset}`);
    const second = Date.parse(`2025-07-03T12:00:00.001${offset}`);
    expect(issues(trade, new Date(second))).toEqual([]);
    expect(issues(trade, new Date(second - 1))).toEqual(["/executions/1/madeAt: Can't be in the future"]);
  });

  test("today ahead of UTC is accepted while it's still yesterday in UTC", () => {
    const trade = at('2025-07-04', '2025-07-04T08:00:00+09:00', '2025-07-04T08:10:00+09:00');
    expect(issues(trade, new Date('2025-07-03T23:30:00Z'))).toEqual([]);
  });

  test.each([
    '2025-07-03T09:30:00',
    '2025-07-03T09:30:00Z',
    '2025-07-03T09:30+00:00',
    '2025-07-03 09:30:00+00:00',
    '2025-07-03T24:00:00+00:00',
    '2025-07-03T09:30:00+0000',
    '2025-02-30T09:30:00+00:00',
    '2025-07-03',
    '',
    1751535000000,
  ])('madeAt %j is rejected: it needs a real date, seconds and an offset', (madeAt) => {
    expect(pointers(withBuy({ madeAt }))).toEqual(['/executions/0/madeAt']);
  });

  test.each(['0000-01-01T00:00:00+00:01', '9999-12-31T23:59:00-00:01'])(
    '%s is rejected, as it has no four-digit year in UTC',
    (time) => {
      const message = 'Must be within the years 0000 to 9999 in UTC';
      expect(issues(withBuy({ madeAt: time }))).toEqual([`/executions/0/madeAt: ${message}`]);
      expect(issues(withTrade({ news: 'x', newsTime: time }))).toEqual([`/newsTime: ${message}`]);
    },
  );

  test.each(['0000-01-01T01:00:00+01:00', '9999-12-31T22:59:59-01:00'])('%s is within the years in UTC', (madeAt) => {
    const date = madeAt.slice(0, 10);
    expect(issues(at(date, madeAt, madeAt), new Date('+010000-01-02T00:00:00Z'))).toEqual([]);
  });
});

describe('BI5: news and its time', () => {
  const news = 'Earnings beat';

  test('leaving the news fields out means null', () => {
    const { news: _news, newsTime: _newsTime, ...withoutNews } = validTrade;
    expect(newTradeSchema(NOW).parse(withoutNews)).toEqual(validTrade);
    expect(issues({ ...withoutNews, news })).toEqual(['/newsTime: News needs a time']);
    expect(issues({ ...withoutNews, newsTime: '2025-07-03T08:00:00+00:00' })).toEqual([
      '/news: A news time needs news',
    ]);
  });

  test('news and newsTime are both set or both null', () => {
    expect(issues(withTrade({ news }))).toEqual(['/newsTime: News needs a time']);
    expect(issues(withTrade({ newsTime: '2025-07-03T08:00:00+00:00' }))).toEqual(['/news: A news time needs news']);
  });

  test.each([
    ['the evening before', '2025-07-02T20:00:00+00:00'],
    ['exactly at the last execution', '2025-07-03T09:45:00+00:00'],
    ['the same instant, ahead of UTC', '2025-07-03T18:45:00+09:00'],
    ['the same instant, behind UTC', '2025-07-03T04:45:00-05:00'],
  ])('newsTime %s is accepted', (_, newsTime) => {
    expect(issues(withTrade({ news, newsTime }))).toEqual([]);
  });

  test.each(['2025-07-03T09:45:00.001+00:00', '2025-07-03T18:45:01+09:00', '2025-07-03T04:45:01-05:00'])(
    'newsTime %s is after the last execution',
    (newsTime) => {
      expect(issues(withTrade({ news, newsTime }))).toEqual(["/newsTime: Can't be after the last execution"]);
    },
  );

  test('the date as sent is what counts, even when the instant is early enough', () => {
    const newsTime = '2025-07-04T00:30:00+15:00'; // 09:30 UTC on the 3rd
    expect(issues(withTrade({ news, newsTime }))).toEqual(["/newsTime: Can't be dated after the trade"]);
  });

  test('the last execution is the latest instant, not the last in the list or the latest clock time', () => {
    const newsTime = '2025-07-03T09:40:00+00:00';
    expect(issues(withTrade({ news, newsTime, executions: [sell, buy] }))).toEqual([]);
    // 10:00+09:00 reads later than 09:45+00:00 but is 8 hours earlier.
    const executions = [sell, { ...buy, madeAt: '2025-07-03T10:00:00+09:00' }];
    expect(issues(withTrade({ news, newsTime, executions }))).toEqual([]);
  });

  test.each(['2025-07-03T08:00:00', '2025-07-03T08:00:00Z', '2025-02-30T08:00:00+00:00', ''])(
    'newsTime %j is rejected',
    (newsTime) => {
      expect(pointers(withTrade({ news, newsTime }))).toEqual(['/newsTime']);
    },
  );
});

describe('several mistakes at once', () => {
  test('an invalid field does not hide unrelated cross-field errors', () => {
    const trade = {
      ...validTrade,
      symbol: 5,
      volume: 1.5,
      sector: undefined,
      extra: 1,
      news: 'Earnings beat',
      executions: [
        { ...buy, order: 50, price: 1.5, madeAt: '2025-07-04T09:30:00+00:00' },
        { ...sell, filled: 90 },
      ],
    };
    expect(pointers(trade)).toEqual([
      '/symbol',
      '/sector',
      '/volume',
      '/executions/0/price',
      '/extra',
      '/executions/0/filled',
      '/executions/0/madeAt',
      '/executions',
      '/newsTime',
    ]);
  });

  test('a rule is skipped when a value it needs is invalid', () => {
    const late = { news: 'Earnings beat', newsTime: '2025-07-03T10:00:00+00:00' };
    // BI5: the last execution isn't known.
    expect(pointers({ ...withBuy({ madeAt: '' }), ...late })).toEqual(['/executions/0/madeAt']);
    // BI2: the sum isn't known.
    expect(pointers(withTrade({ executions: [buy, { ...sell, filled: '90' }] }))).toEqual(['/executions/1/filled']);
    // BI4: there's no date to compare with, but a time can still be in the future.
    expect(pointers(withTrade({ date: '' }), new Date('2025-07-03T09:40:00Z'))).toEqual([
      '/date',
      '/executions/1/madeAt',
    ]);
  });
});
