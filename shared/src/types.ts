import type { z } from 'zod';
import type { newTradeSchema, SECTORS, SIDES } from './schemas.ts';

export type Side = (typeof SIDES)[number];
export type Sector = (typeof SECTORS)[number];
export type NewTrade = z.infer<ReturnType<typeof newTradeSchema>>;
export type NewExecution = NewTrade['executions'][number];

export type Summary = {
  direction: 'LONG' | 'SHORT';
  shares: number;
  avgEntryPrice: string;
  avgExitPrice: string;
  grossPnl: string;
};
