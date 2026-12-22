import type { z } from 'zod';
import type {
  createdTradeSchema,
  newTradeSchema,
  problemSchema,
  SECTORS,
  SIDES,
  tradePageSchema,
  tradeSchema,
} from './schemas.ts';

export type Side = (typeof SIDES)[number];
export type Sector = (typeof SECTORS)[number];
export type NewTrade = z.infer<ReturnType<typeof newTradeSchema>>;
export type NewExecution = NewTrade['executions'][number];

/** A trade as returned by the API. */
export type Trade = z.infer<typeof tradeSchema>;
export type Execution = Trade['executions'][number];
export type Summary = Trade['summary'];
export type TradePage = z.infer<typeof tradePageSchema>;
export type CreatedTrade = z.infer<typeof createdTradeSchema>;
/** An RFC 9457 Problem Details body. `errors` is only there on a validation failure. */
export type Problem = z.infer<typeof problemSchema>;
