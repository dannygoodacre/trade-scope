import react from '@vitejs/plugin-react';
import { defaultClientConditions } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // Use shared/'s source, so it doesn't need building first.
  resolve: { conditions: ['source', ...defaultClientConditions] },
  test: { environment: 'jsdom' },
});
