import {
  type CreatedTrade,
  newTradeSchema,
  summariseTrade,
  type Trade,
  tradePageQuerySchema,
} from '@trade-scope/shared';
import express from 'express';
import type { Kysely } from 'kysely';
import type { Database } from '../db/database.ts';
import { createTrade, deleteTrade, getTrade, listTrades, type StoredTrade } from '../db/trades.ts';
import { HttpError, methodNotAllowed, parseRequest } from '../errors.ts';

// BI8: the summary is computed on every read.
const toTrade = (trade: StoredTrade): Trade => ({ ...trade, summary: summariseTrade(trade.executions) });

// Plain digits only, because Number() also reads "1e3", "0x1" and " 1". Past the safe integers it rounds,
// so it could match another trade's id.
function parseId(text: string) {
  const id = Number(text);
  if (!/^[1-9]\d*$/.test(text) || !Number.isSafeInteger(id)) {
    throw new HttpError(400, 'Trade id must be a positive integer');
  }
  return id;
}

/** The routes under `/api/trades`. */
export function tradesRouter(db: Kysely<Database>) {
  const router = express.Router();

  router
    .route('/')
    .get(async (req, res) => {
      const { page, limit } = parseRequest(tradePageQuerySchema, req.query);
      const { trades, total } = await listTrades(db, page, limit);
      res.json({
        trades: trades.map(toTrade),
        totalItems: total,
        totalPages: Math.ceil(total / limit),
        currentPage: page,
      });
    })
    .post(async (req, res) => {
      // BI4: "now" is when this trade is written, so it's read on every request.
      const id = await createTrade(db, parseRequest(newTradeSchema(new Date()), req.body));
      const created: CreatedTrade = { id };
      res.status(201).location(`/api/trades/${id}`).json(created);
    })
    .all(methodNotAllowed('GET', 'POST'));

  router
    .route('/:id')
    .get(async (req, res) => {
      const trade = await getTrade(db, parseId(req.params.id));
      if (!trade) throw new HttpError(404, 'No such trade');
      res.json(toTrade(trade));
    })
    .delete(async (req, res) => {
      if (!(await deleteTrade(db, parseId(req.params.id)))) throw new HttpError(404, 'No such trade');
      res.status(204).end();
    })
    .all(methodNotAllowed('GET', 'DELETE'));

  return router;
}
