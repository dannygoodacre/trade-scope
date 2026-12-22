import type { Problem } from '@trade-scope/shared';

/** The server answered with an error status. `problem` is undefined if the body wasn't Problem Details. */
export class HttpError extends Error {
  override name = 'HttpError';
  readonly status: number;
  readonly problem: Problem | undefined;

  constructor(status: number, problem?: Problem) {
    super(problem?.detail ?? `The server responded with status ${status}`);
    this.status = status;
    this.problem = problem;
  }
}

/** No complete response arrived. A write may still have reached the server. */
export class NetworkError extends Error {
  override name = 'NetworkError';
}

/** The server reported success, but the response isn't what api.md promises. */
export class ContractError extends Error {
  override name = 'ContractError';
}
