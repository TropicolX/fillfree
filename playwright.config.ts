import { defineConfig } from '@playwright/test';

/** The tests that time what the person waits for, tagged so: they run alone, before the rest. */
const TIMED = /@timed/;

/** What only the release check runs, and what only stock Firefox does. */
const ELSEWHERE = ['**/*.firefox.spec.ts', '**/release/**'];

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  reporter: [['list']],
  use: {
    // Traces record typed values, so they are kept only for failures and never for live checks.
    trace: 'retain-on-failure',
  },
  projects: [
    // The tests that measure how long the person waits, or how fills follow one another, run
    // before the rest and with nothing beside them: `pnpm e2e` runs this project first, on one
    // worker, so they don't run beside each other either. In the full run, with every worker busy,
    // the welcome's "ready within 300 ms" measured anything from 72 to 355 ms, and 84 to 157 ms
    // alone, so the suite's own load was what the bound was catching. The practice run's ring and
    // flash failed the same way.
    { name: 'timed', grep: TIMED, testIgnore: ELSEWHERE },
    { name: 'chromium', grepInvert: TIMED, testIgnore: ELSEWHERE },
    // Firefox runs a smoke test of the main flows (SPEC 6) in stock Firefox, over WebDriver BiDi.
    { name: 'firefox', testMatch: '**/*.firefox.spec.ts', testIgnore: '**/release/**' },
    // `pnpm release` makes the zips, then this checks each one installs (SPEC 6).
    { name: 'release', testMatch: '**/release/*.spec.ts' },
  ],
});
