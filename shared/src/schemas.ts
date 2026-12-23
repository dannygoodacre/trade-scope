import { z } from 'zod';

export const SIDES = ['BUY', 'SELL'] as const;

/** The 11 GICS sectors plus `Other`, in the order the form lists them. */
export const SECTORS = [
  'Energy',
  'Materials',
  'Industrials',
  'Consumer Discretionary',
  'Consumer Staples',
  'Health Care',
  'Financials',
  'Information Technology',
  'Communication Services',
  'Utilities',
  'Real Estate',
  'Other',
] as const;

const objectErrors: z.core.$ZodErrorMap = (issue) =>
  issue.code === 'unrecognized_keys' ? 'Unknown field' : 'Must be an object';

// Not z.int(): its issue for a fraction aborts the parse, which would hide every cross-field error.
// Safe integers only, because JSON.parse has already rounded anything bigger.
const quantity = z
  .number('Must be a whole number')
  .refine((n) => Number.isSafeInteger(n) && n > 0, 'Must be a whole number more than 0');

const SYMBOL = /^[A-Z0-9.-]{1,10}$/;
const SYMBOL_MESSAGE = 'Symbol must be 1 to 10 letters, digits, dots or hyphens';
const NEWS_MESSAGE = 'News must be 1 to 2000 characters';
const PRICE_MESSAGE = 'Price must be more than 0, with at most 4 decimal places';

const side = z.enum(SIDES, 'Side must be BUY or SELL');
// BI3: the lookahead needs a non-zero digit, so "more than 0" is checked without going through a float.
const price = z.string(PRICE_MESSAGE).regex(/^(?=.*[1-9])\d+(\.\d{1,4})?$/, PRICE_MESSAGE);
const date = z.iso.date('Must be a real date, as YYYY-MM-DD');
// BI4: `Z` would give the UTC date, not the user's, so the date check could pass or fail wrongly.
const instant = z.iso
  .datetime({ offset: true, error: 'Must be a real date and time with a UTC offset' })
  .refine((s) => !s.endsWith('Z'), 'Must use a UTC offset such as +00:00, not Z')
  // It's stored in UTC with a four-digit year, and an offset can push the first or last one outside that.
  .refine((s) => {
    // NaN for text that isn't a time, which passes here: the format check has already reported it.
    const year = new Date(s).getUTCFullYear();
    return !(year < 0 || year > 9999);
  }, 'Must be within the years 0000 to 9999 in UTC');
const news = z.string(NEWS_MESSAGE).trim().min(1, NEWS_MESSAGE).max(2000, NEWS_MESSAGE).nullable().default(null);
const newsTime = instant.nullable().default(null);

const newExecution = z.strictObject(
  { side, price, order: quantity, filled: quantity, madeAt: instant },
  { error: objectErrors },
);

const newTrade = z.strictObject(
  {
    symbol: z.string(SYMBOL_MESSAGE).trim().toUpperCase().regex(SYMBOL, SYMBOL_MESSAGE),
    sector: z.enum(SECTORS, 'Sector must be one of the listed sectors'),
    date,
    volume: quantity,
    float: quantity,
    news,
    newsTime,
    executions: z.array(newExecution, 'Must be a list of executions'),
  },
  { error: objectErrors },
);

const orUndefined = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);

// What the cross-field rules read: an invalid field is undefined, so each rule can skip only what it can't judge.
const readable = z.object({
  date: orUndefined(date),
  news: orUndefined(news),
  newsTime: orUndefined(newsTime),
  executions: orUndefined(
    z.array(
      orUndefined(
        z.object({
          side: orUndefined(side),
          order: orUndefined(quantity),
          filled: orUndefined(quantity),
          madeAt: orUndefined(instant),
        }),
      ),
    ),
  ),
});

const datePart = (sent: string) => sent.slice(0, 10);

// Zod puts an unknown field's issue on its parent object; move it to the field itself.
function pointAtUnknownKeys(ctx: z.core.$RefinementCtx) {
  const issues = ctx.issues.splice(0);
  for (const issue of issues) {
    if (issue.code !== 'unrecognized_keys') ctx.issues.push(issue);
    else for (const key of issue.keys) ctx.issues.push({ ...issue, keys: [key], path: [...(issue.path ?? []), key] });
  }
}

/** A trade as sent to `POST /api/trades`. `now` is the latest instant an execution may have. */
export const newTradeSchema = (now: Date) =>
  newTrade.superRefine(
    (value, ctx) => {
      pointAtUnknownKeys(ctx);

      const trade = readable.safeParse(value).data;
      if (!trade) return;
      const fail = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });

      const executions = trade.executions ?? [];
      for (const [i, execution] of executions.entries()) {
        if (!execution) continue;
        const { order, filled, madeAt } = execution;
        if (order !== undefined && filled !== undefined && filled > order) {
          fail(['executions', i, 'filled'], "Filled can't be more than order"); // BI3
        }
        if (madeAt === undefined) continue;
        if (trade.date !== undefined && datePart(madeAt) !== trade.date) {
          fail(['executions', i, 'madeAt'], "Must be on the trade's date"); // BI4
        }
        if (Date.parse(madeAt) > now.getTime()) {
          fail(['executions', i, 'madeAt'], "Can't be in the future"); // BI4
        }
      }

      // One error at a time: with one execution a side is always missing, and with a side missing it's never closed.
      const sides = executions.map((e) => e?.side);
      if (trade.executions && sides.length < 2) {
        fail(['executions'], 'A trade needs at least 2 executions'); // BI1
      } else if (trade.executions && !sides.includes(undefined)) {
        const filled = executions.map((e) => e?.filled);
        if (!SIDES.every((s) => sides.includes(s))) {
          fail(['executions'], 'A trade needs at least one BUY and one SELL'); // BI1
        } else if (!filled.includes(undefined)) {
          // BI2: BigInt, because a sum of safe integers can be too big to be exact.
          const net = filled.reduce((sum, n, i) => sum + BigInt(n ?? 0) * (sides[i] === 'BUY' ? 1n : -1n), 0n);
          if (net !== 0n) fail(['executions'], "The trade isn't closed: shares bought and sold must be equal");
        }
      }

      // BI5
      if (typeof trade.news === 'string' && trade.newsTime === null) fail(['newsTime'], 'News needs a time');
      if (trade.news === null && typeof trade.newsTime === 'string') fail(['news'], 'A news time needs news');
      if (typeof trade.newsTime === 'string') {
        if (trade.date !== undefined && datePart(trade.newsTime) > trade.date) {
          fail(['newsTime'], "Can't be dated after the trade");
        }
        // NaN when a time is invalid, which makes the comparison false: the last execution isn't known.
        const last = Math.max(...executions.map((e) => Date.parse(e?.madeAt ?? '')));
        if (executions.length > 0 && Date.parse(trade.newsTime) > last) {
          fail(['newsTime'], "Can't be after the last execution");
        }
      }
    },
    // Without this, Zod skips every cross-field rule as soon as one field has the wrong type.
    { when: () => true },
  );

// Query values are text. Plain digits only, because Number() also reads "1e3", "0x1" and " 1". A repeated parameter
// arrives as an array, so it fails too. Past the safe integers a number rounds, and couldn't be echoed back exactly.
const queryNumber = (message: string, max = Number.MAX_SAFE_INTEGER) =>
  z
    .string(message)
    .regex(/^[1-9]\d*$/, message)
    .transform(Number)
    .refine((n) => n <= max, message);

/** The query of `GET /api/trades`. */
export const tradePageQuerySchema = z
  .strictObject(
    {
      page: queryNumber('Page must be a whole number of 1 or more').default(1),
      limit: queryNumber('Limit must be a whole number from 1 to 100', 100).default(25),
    },
    { error: objectErrors },
  )
  // `when`, so unknown parameters are pointed at even if another one is invalid.
  .superRefine((_query, ctx) => pointAtUnknownKeys(ctx), { when: () => true });

// Responses. They're strict like requests, so a field one side adds or renames alone fails loudly. Nothing is
// transformed (FI2 shows what the API returned), and the cross-field write rules aren't repeated: the data is stored.
const utcInstant = z.iso.datetime({ precision: 3 });
const count = z.int().min(0);

const summarySchema = z.strictObject({
  direction: z.enum(['LONG', 'SHORT']),
  // Not `quantity`: a sum of safe integers can be bigger than a safe integer, and must not make the trade unreadable.
  shares: z.number().refine((n) => Number.isInteger(n) && n > 0),
  avgEntryPrice: z.string().regex(/^\d+\.\d{4}$/),
  avgExitPrice: z.string().regex(/^\d+\.\d{4}$/),
  grossPnl: z.string().regex(/^-?\d+\.\d{2,4}$/),
});

/** The body of `GET /api/trades/{id}`. */
export const tradeSchema = z.strictObject({
  id: quantity,
  symbol: z.string().regex(SYMBOL),
  sector: z.enum(SECTORS),
  date,
  volume: quantity,
  float: quantity,
  news: z.string().min(1).max(2000).nullable(),
  newsTime: utcInstant.nullable(),
  executions: z.array(
    z.strictObject({ id: quantity, side, price, order: quantity, filled: quantity, madeAt: utcInstant }),
  ),
  summary: summarySchema,
});

/** The body of `GET /api/trades`. */
export const tradePageSchema = z.strictObject({
  trades: z.array(tradeSchema),
  totalItems: count,
  totalPages: count,
  currentPage: quantity,
});

/** The `201` body of `POST /api/trades`. */
export const createdTradeSchema = z.strictObject({ id: quantity });

/** The body of every 4xx and 5xx. Not strict: RFC 9457 has clients ignore members they don't know. */
export const problemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.int(),
  detail: z.string(),
  instance: z.string(),
  errors: z.array(z.object({ pointer: z.string(), message: z.string() })).optional(),
});
