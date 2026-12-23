import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  // One at a time: every test shares the one database, and starts by emptying it.
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://localhost:5173',
    // On for passing tests too, so the report shows the page at every step.
    trace: 'on',
  },
  // Never reuses a running server: the tests delete every trade, and that server could have the developer's own.
  webServer: [
    {
      name: 'backend',
      command: 'node --conditions=@trade-scope/source src/server.ts',
      cwd: '../backend',
      env: { DATABASE_PATH: ':memory:' },
      url: 'http://127.0.0.1:3000/api/trades?page=1&limit=10',
      reuseExistingServer: false,
    },
    {
      name: 'frontend',
      command: 'npm run dev -- --strictPort',
      url: 'http://localhost:5173',
      reuseExistingServer: false,
    },
  ],
});
