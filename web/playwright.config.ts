import { defineConfig, devices } from '@playwright/test';

const API = 'http://localhost:8788';
const WEB = 'http://localhost:3100';
const coverageDir = process.env.SERVER_COVERAGE_DIR ?? '/tmp/crowdplay-server-cov';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 3,
  reporter: [['list'], ['json', { outputFile: '../coverage/e2e-results.json' }]],
  globalTeardown: './e2e/teardown.ts',
  use: {
    baseURL: WEB,
    trace: 'retain-on-failure',
    ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}),
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, testIgnore: /mobile/ },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: /mobile/ },
  ],
  webServer: [
    {
      command: 'node --disable-warning=ExperimentalWarning dist/index.js',
      cwd: '../server',
      url: `${API}/health`,
      reuseExistingServer: false,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
      env: {
        PORT: '8788',
        DB_PATH: '/tmp/crowdplay-e2e.db',
        WEB_ORIGIN: WEB,
        MAIN_BOTS: '5',
        MODE_BOTS: '3',
        HOST_KEY: 'e2e-host-key',
        STRIPE_SECRET_KEY: 'sk_test_e2e',
        STRIPE_WEBHOOK_SECRET: 'whsec_e2e',
        STRIPE_API_BASE: process.env.STRIPE_API_BASE ?? 'http://localhost:12111',
        NODE_V8_COVERAGE: coverageDir,
      },
    },
    {
      command: 'pnpm next start -p 3100',
      url: WEB,
      reuseExistingServer: false,
    },
  ],
});
