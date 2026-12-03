import { defineConfig, devices } from '@playwright/test';

// End-to-end tests against the local Moodle from dev/dev.sh (see README.md).
export default defineConfig({
  testDir: 'tests/e2e',
  // The tests share one Moodle database, so run them one after the other.
  fullyParallel: false,
  workers: 1,
  globalSetup: './tests/e2e/global-setup.ts',
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://localhost:${process.env.BBZCAL_PORT ?? '8090'}`,
    trace: 'retain-on-failure',
  },
});
