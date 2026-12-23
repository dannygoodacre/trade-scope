import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Use shared/'s source, so tests don't need it built.
  ssr: { resolve: { conditions: ['@trade-scope/source'] } },
});
