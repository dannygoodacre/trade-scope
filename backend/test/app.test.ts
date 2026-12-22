import { newTradeSchema, SIDES } from '@trade-scope/shared';
import express, { type Router } from 'express';
import type { Kysely } from 'kysely';
import request, { type Response } from 'supertest';
import { afterEach, beforeEach, describe, expect, vi } from 'vitest';
import { createApp } from '../src/app.ts';
import type { Database } from '../src/db/database.ts';
import { HttpError, methodNotAllowed, parseRequest } from '../src/errors.ts';
import { test } from './database.ts';

const schema = newTradeSchema(new Date('2030-01-01T00:00:00Z'));
const execution = (side: string) => ({
  side,
  price: '1.50',
  order: 100,
  filled: 100,
  madeAt: '2025-07-03T09:30:00+00:00',
});
const trade = {
  symbol: 'AAPL',
  sector: 'Information Technology',
  date: '2025-07-03',
  volume: 1000000,
  float: 5000000,
  executions: [execution('BUY'), execution('SELL')],
};
const SECRET = 'secret-9f3a';

// Throwaway routes, for failures the app's own can't be made to have.
function testRoutes() {
  const api: Router = express.Router();
  api
    .route('/echo')
    .post((req, res) => {
      res.json(parseRequest(schema, req.body));
    })
    .all(methodNotAllowed('POST'));
  api
    .route('/items/:id')
    .get((_req, res) => {
      res.json({});
    })
    .delete((_req, res) => {
      res.sendStatus(204);
    })
    .all(methodNotAllowed('GET', 'DELETE'));
  api.get('/missing', () => {
    throw new HttpError(404, 'No such trade');
  });
  api.get('/throws', () => {
    throw new Error(SECRET);
  });
  api.get('/rejects', () => Promise.reject(new Error(SECRET)));
  api.get('/throws-string', () => {
    throw SECRET;
  });
  api.get('/zod-bug', () => {
    schema.parse({});
  });
  api.get('/status-bug', () => {
    throw Object.assign(new Error(SECRET), { status: 404 });
  });
  api.post('/body-bug', (req) => {
    throw Object.assign(new Error('boom'), { body: req.body as unknown });
  });
  api.get('/half-sent', (_req, res) => {
    res.write('partial');
    throw new Error('after the response started');
  });
  return api;
}

const app = (db: Kysely<Database>) => createApp(db, testRoutes());

const logged = vi.spyOn(console, 'error');
beforeEach(() => {
  logged.mockReset().mockImplementation(() => {});
});
// BAT15: no response may allow another origin, and every error is Problem Details (BI10).
function expectProblem(response: Response, status: number, detail: string, instance: string) {
  expect(response.status).toBe(status);
  expect(response.headers['content-type']).toBe('application/problem+json');
  expect(response.headers).not.toHaveProperty('access-control-allow-origin');
  expect(response.headers).not.toHaveProperty('x-powered-by');
  expect(JSON.parse(response.text)).toMatchObject({ type: 'about:blank', status, detail, instance });
}
const errorsOf = (response: Response) => (JSON.parse(response.text) as { errors: unknown }).errors;
const postJson = (db: Kysely<Database>, body: string, path = '/api/echo') =>
  request(app(db)).post(path).set('Content-Type', 'application/json').send(body);

afterEach(({ task }) => {
  // Only unexpected errors are logged: the tests that expect a log are named for it.
  if (!task.name.includes('logged')) expect(logged).not.toHaveBeenCalled();
});

describe('expected errors', () => {
  test('BAT15: an unknown route is 404, without its query string in instance', async ({ db }) => {
    const response = await request(createApp(db)).get('/api/nope?x=<script>');
    expectProblem(response, 404, 'No such route', '/api/nope');
    expect(JSON.parse(response.text)).toStrictEqual({
      type: 'about:blank',
      title: 'Not Found',
      status: 404,
      detail: 'No such route',
      instance: '/api/nope',
    });
  });

  test("BAT15: a handler's HttpError keeps its status and detail", async ({ db }) => {
    expectProblem(await request(app(db)).get('/api/missing'), 404, 'No such trade', '/api/missing');
  });

  test.for(['/api/%E0%A4%A', '/api/items/%E0%A4%A', '/%E0%A4%A'])(
    'BI10: the badly encoded path %s is 400',
    async (path, { db }) => {
      expectProblem(await request(app(db)).get(path), 400, 'Malformed URL', path);
    },
  );

  test.for(['{"symbol":', `"${SECRET}"`])('BAT9: the malformed JSON body %s is 400', async (body, { db }) => {
    const response = await postJson(db, body);
    expectProblem(response, 400, 'Malformed JSON body', '/api/echo');
    expect(response.text).not.toContain(SECRET);
    expect(errorsOf(response)).toBeUndefined();
  });

  test('BI10: a body over the size limit is 413', async ({ db }) => {
    const response = await postJson(db, JSON.stringify({ news: 'x'.repeat(200_000) }));
    expectProblem(response, 413, 'Request body is too large', '/api/echo');
  });

  test.for([
    ['Content-Type', 'application/json; charset=latin1', 'Unsupported charset'],
    ['Content-Type', 'application/json; charset=utf-99', 'Unsupported charset'],
    ['Content-Encoding', 'compress', 'Unsupported content encoding'],
  ] as const)('BI10: %s %s is 415', async ([header, value, detail], { db }) => {
    const response = await request(app(db))
      .post('/api/echo')
      .set('Content-Type', 'application/json')
      .set(header, value)
      .send('{}');
    expectProblem(response, 415, detail, '/api/echo');
  });

  test('BI10: a body that does not decompress is 400', async ({ db }) => {
    const response = await request(app(db))
      .post('/api/echo')
      .set('Content-Type', 'application/json')
      .set('Content-Encoding', 'gzip')
      .send('not gzip');
    expectProblem(response, 400, "The request couldn't be read", '/api/echo');
  });

  test('BAT15: a wrong method is 405, listing exactly the allowed ones', async ({ db }) => {
    for (const method of ['put', 'post', 'patch', 'options'] as const) {
      const response = await request(app(db))[method]('/api/items/1');
      expectProblem(response, 405, 'Method not allowed', '/api/items/1');
      expect(response.headers.allow).toBe('GET, DELETE');
    }
    expect((await request(app(db)).head('/api/items/1')).status).toBe(200);
    expect((await request(app(db)).head('/api/echo')).status).toBe(405);
  });
});

describe('validation errors', () => {
  test('BI10: one error has its pointer and a singular detail', async ({ db }) => {
    const response = await postJson(db, JSON.stringify({ ...trade, volume: '5' }));
    expectProblem(response, 400, '1 validation error occurred.', '/api/echo');
    expect(errorsOf(response)).toStrictEqual([{ pointer: '/volume', message: 'Must be a whole number' }]);
  });

  test('BAT9: nested and unknown fields each get an escaped pointer', async ({ db }) => {
    const executions = [{ ...execution('BUY'), 'a/b~1': 1 }, execution('SELL')];
    const response = await postJson(db, JSON.stringify({ ...trade, executions, '': 1 }));
    expectProblem(response, 400, '2 validation errors occurred.', '/api/echo');
    expect(errorsOf(response)).toEqual(
      expect.arrayContaining([
        { pointer: '/executions/0/a~1b~01', message: 'Unknown field' },
        { pointer: '/', message: 'Unknown field' },
      ]),
    );
  });

  test.for([
    ['an array', 'application/json', '[]'],
    ['no JSON content type', 'text/plain', '{}'],
    ['no body', undefined, undefined],
  ] as const)('BI10: %s is 400 with the pointer to the whole body', async ([, type, body], { db }) => {
    const pending = request(app(db)).post('/api/echo');
    if (type) void pending.set('Content-Type', type);
    const response = await pending.send(body);
    expectProblem(response, 400, '1 validation error occurred.', '/api/echo');
    expect(errorsOf(response)).toStrictEqual([{ pointer: '', message: 'Must be an object' }]);
  });
});

describe('unexpected errors', () => {
  test.for(['throws', 'rejects', 'zod-bug', 'status-bug'])(
    'BI10: %s is a 500 that leaks nothing, logged once with its stack',
    async (route, { db }) => {
      const response = await request(app(db)).get(`/api/${route}`);
      expectProblem(response, 500, 'An unexpected error occurred', `/api/${route}`);
      expect(Object.keys(JSON.parse(response.text) as object)).toStrictEqual([
        'type',
        'title',
        'status',
        'detail',
        'instance',
      ]);
      expect(response.text).not.toContain(SECRET);
      expect(logged).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/Error[\s\S]*\n\s+at /));
    },
  );

  test('BI10: a thrown string is a 500, logged without its value', async ({ db }) => {
    const response = await request(app(db)).get('/api/throws-string');
    expectProblem(response, 500, 'An unexpected error occurred', '/api/throws-string');
    expect(response.text).not.toContain(SECRET);
    expect(logged).toHaveBeenCalledExactlyOnceWith('A string was thrown, not an Error');
  });

  test('BI10: a request body on an error is never logged', async ({ db }) => {
    await postJson(db, JSON.stringify({ news: SECRET }), '/api/body-bug');
    expect(logged).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logged.mock.calls)).not.toContain(SECRET);
  });

  test('BI10: an error after the response started closes the connection, left to Express', async ({ db }) => {
    await expect(request(app(db)).get('/api/half-sent')).rejects.toThrow();
    // Express's own handler takes over, and it stays quiet when NODE_ENV is test.
  });
});

test('shared resolves from source, without a build', () => {
  expect(SIDES).toContain('BUY');
});
