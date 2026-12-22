import Big from 'big.js';
import type { NewExecution, Side, Summary } from './types.ts';

// A private constructor, so how it divides can't change, or be changed by, anyone else's Big.
// BI8: it divides the exact sums straight to 4 places, so an average is rounded only once.
const Decimal = Big();
Decimal.DP = 4;
Decimal.RM = Decimal.roundHalfUp;

/**
 * The summary of a closed, valid trade. It doesn't check either: it throws without both a BUY and a SELL,
 * and the P&L of a trade that isn't closed means nothing.
 */
export const summariseTrade = (
  executions: readonly Pick<NewExecution, 'side' | 'price' | 'filled' | 'madeAt'>[],
): Summary => {
  const total = (side: Side) =>
    executions
      .filter((e) => e.side === side)
      .reduce(
        ({ shares, value }, e) => ({
          shares: shares.plus(e.filled),
          value: value.plus(new Decimal(e.price).times(e.filled)),
        }),
        { shares: new Decimal(0), value: new Decimal(0) },
      );
  const buys = total('BUY');
  const sells = total('SELL');

  // Instants, because offsets make string order wrong. The sort is stable, so a tie keeps input order.
  const [first] = executions.toSorted((a, b) => Date.parse(a.madeAt) - Date.parse(b.madeAt));
  if (!first || buys.shares.eq(0) || sells.shares.eq(0)) {
    throw new Error('A summary needs at least one BUY and one SELL');
  }
  const [entry, exit] = first.side === 'BUY' ? [buys, sells] : [sells, buys];
  // Places as written, so "1.5000" counts as 4.
  const places = Math.max(2, ...executions.map((e) => e.price.split('.')[1]?.length ?? 0));

  return {
    direction: first.side === 'BUY' ? 'LONG' : 'SHORT',
    shares: Number(entry.shares.toFixed()),
    avgEntryPrice: entry.value.div(entry.shares).toFixed(4),
    avgExitPrice: exit.value.div(exit.shares).toFixed(4),
    grossPnl: sells.value.minus(buys.value).toFixed(places),
  };
};
