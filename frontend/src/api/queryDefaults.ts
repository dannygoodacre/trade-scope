import type { DefaultOptions } from '@tanstack/react-query';
import { HttpError, NetworkError } from './errors.ts';

export const queryDefaults: DefaultOptions = {
  queries: {
    // The server is on this machine, so it's reachable even when the browser says it's offline.
    networkMode: 'always',
    // Only what may pass by itself. Once, so a server that's down shows as an error after about a second.
    retry: (failures, error) =>
      failures < 1 && (error instanceof NetworkError || (error instanceof HttpError && error.status >= 500)),
  },
  // Never retried: a create whose response was lost may have been stored, and would be stored twice.
  mutations: { networkMode: 'always', retry: false },
};
