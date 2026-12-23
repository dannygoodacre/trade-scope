import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defaultClientConditions } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    // Use shared/'s source, so it doesn't need building first. The name is ours, because libraries use plain
    // `source` for files they don't publish.
    conditions: ['@trade-scope/source', ...defaultClientConditions],
    // Generated shadcn components import each other through the @/ alias.
    tsconfigPaths: true,
  },
  server: { proxy: { '/api': 'http://127.0.0.1:3000' } },
  // Not e2e/, whose tests are Playwright's.
  test: { environment: 'jsdom', dir: 'test' },
});
