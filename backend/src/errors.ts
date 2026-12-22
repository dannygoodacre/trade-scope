import { STATUS_CODES } from 'node:http';
import type { ErrorRequestHandler, RequestHandler } from 'express';

/** A failure to report to the client. `detail` is sent as it is, so never put internal or unchecked text in it. */
export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
  }
}

interface Issue {
  path: PropertyKey[];
  message: string;
}

class ValidationError extends Error {
  readonly issues: Issue[];

  constructor(issues: Issue[]) {
    super('Request validation failed');
    this.issues = issues;
  }
}

interface Schema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false; error: { issues: Issue[] } };
}

/**
 * Validates part of a request, such as its body, with a Zod schema. A failure is a 400.
 * Use it for request data only: any other ZodError is our own bug, and stays a 500.
 */
export function parseRequest<T>(schema: Schema<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new ValidationError(result.error.issues);
  return result.data;
}

/** Goes last on a route, as `.all(methodNotAllowed('GET', 'DELETE'))`. */
export function methodNotAllowed(...allowed: string[]): RequestHandler {
  return (_req, res) => {
    res.set('Allow', allowed.join(', '));
    throw new HttpError(405, 'Method not allowed');
  };
}

// RFC 6901: `~` first, or the `~` in `~1` would be escaped again. An issue on the whole value has the pointer ''.
const pointer = (path: PropertyKey[]) =>
  path.map((key) => `/${String(key).replaceAll('~', '~0').replaceAll('/', '~1')}`).join('');

// body-parser's error types. Its own messages aren't sent: some of them quote the request.
const BODY_ERRORS: Partial<Record<string, string>> = {
  'entity.parse.failed': 'Malformed JSON body',
  'entity.too.large': 'Request body is too large',
  'charset.unsupported': 'Unsupported charset',
  'encoding.unsupported': 'Unsupported content encoding',
};

// Undefined means unexpected. A `status` property alone isn't trusted: an internal error may carry one.
function clientError(error: unknown): { status: number; detail: string } | undefined {
  if (error instanceof HttpError) return { status: error.status, detail: error.message };
  if (!(error instanceof Error) || !('status' in error)) return undefined;
  const { status } = error;
  if (typeof status !== 'number' || status < 400 || status > 499) return undefined;
  // The router's error for a path it can't percent-decode.
  if (error instanceof URIError) return { status, detail: 'Malformed URL' };
  // `expose` marks the errors Express's middleware means for the client.
  if (!('expose' in error) || error.expose !== true) return undefined;
  const type = 'type' in error && typeof error.type === 'string' ? error.type : '';
  return { status, detail: BODY_ERRORS[type] ?? "The request couldn't be read" };
}

function toProblem(error: unknown) {
  if (error instanceof ValidationError) {
    const errors = error.issues.map(({ path, message }) => ({ pointer: pointer(path), message }));
    const noun = errors.length === 1 ? 'error' : 'errors';
    return { status: 400, detail: `${errors.length} validation ${noun} occurred.`, errors };
  }
  const expected = clientError(error);
  if (expected) return expected;
  // Only the stack: printing the error itself would print its properties, which can hold a request body.
  console.error(error instanceof Error ? error.stack : `A ${typeof error} was thrown, not an Error`);
  // BI10: nothing about the failure is sent.
  return { status: 500, detail: 'An unexpected error occurred' };
}

/** BI10: turns every failure into Problem Details (RFC 9457). */
export const errorHandler: ErrorRequestHandler = (error: unknown, req, res, next) => {
  // Too late for a new status or body: Express's handler closes the connection.
  if (res.headersSent) {
    next(error);
    return;
  }
  const { status, detail, errors } = { errors: undefined, ...toProblem(error) };
  // The path only: a query string isn't needed to identify the request, and may hold anything.
  const [instance] = req.originalUrl.split('?');
  const problem = { type: 'about:blank', title: STATUS_CODES[status], status, detail, instance, errors };
  // Node's setHeader and end, because Express's helpers add a charset to the content type.
  res.status(status).setHeader('Content-Type', 'application/problem+json').end(JSON.stringify(problem));
};
