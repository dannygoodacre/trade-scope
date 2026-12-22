import {
  createdTradeSchema,
  type NewTrade,
  problemSchema,
  type Trade,
  type TradePage,
  tradePageSchema,
  tradeSchema,
} from '@trade-scope/shared';
import { ContractError, HttpError, NetworkError } from './errors.ts';

/** Sends a request and returns the body of a success, unparsed. Any other outcome throws. */
async function send(path: string, expectedStatus: number, init: RequestInit = {}): Promise<string> {
  let response: Response;
  let body: string;
  try {
    response = await fetch(path, init);
    body = await response.text();
  } catch (cause) {
    // An abort is the caller's own doing, so it must not be reported as a network failure.
    init.signal?.throwIfAborted();
    throw new NetworkError("Can't reach the server", { cause });
  }
  if (!response.ok) throw new HttpError(response.status, readProblem(body));
  if (response.status !== expectedStatus) {
    throw new ContractError(`Expected status ${expectedStatus}, got ${response.status}`);
  }
  return body;
}

function readProblem(body: string) {
  try {
    return problemSchema.safeParse(JSON.parse(body)).data;
  } catch {
    // Not JSON, such as a proxy's error page. The status is still reported.
    return undefined;
  }
}

function read<T>(schema: { parse: (body: unknown) => T }, body: string): T {
  try {
    return schema.parse(JSON.parse(body));
  } catch (cause) {
    throw new ContractError("The server's response isn't in the expected format", { cause });
  }
}

export async function listTrades(
  { page, limit }: { page: number; limit: number },
  signal?: AbortSignal,
): Promise<TradePage> {
  return read(tradePageSchema, await send(`/api/trades?page=${page}&limit=${limit}`, 200, { signal }));
}

export async function getTrade(id: number, signal?: AbortSignal): Promise<Trade> {
  return read(tradeSchema, await send(`/api/trades/${id}`, 200, { signal }));
}

/** Returns the new trade's id. */
export async function createTrade(trade: NewTrade): Promise<number> {
  const body = await send('/api/trades', 201, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(trade),
  });
  return read(createdTradeSchema, body).id;
}

export async function deleteTrade(id: number): Promise<void> {
  await send(`/api/trades/${id}`, 204, { method: 'DELETE' });
}
