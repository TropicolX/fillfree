import { defineConfig } from '@playwright/test';
import { ELSEWHERE, filesOfShard } from './scripts/ci/e2e-shards';

/** The tests that time what the person waits for, tagged so: they run alone, before the rest. */
const TIMED = /@timed/;

/**
 * On CI, each runner's part of the Chromium tests (E2E_SHARD, as `3/8`), split by how long each
 * file took there (`scripts/ci/e2e-shards.ts`). Without one, the project runs every file.
 */
const SHARD = process.env['E2E_SHARD'];
const shardFiles = SHARD === undefined ? {} : { testMatch: filesOfShard(SHARD) };

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  reporter: [['list']],
  use: {
    // With reduced motion, as a person can ask for in their system's settings, as the unit tests
    // run (`scripts/test/motion.ts`): with motion, each press waited for what it pressed to stop
    // moving, about a second a card. A test of the motion itself turns it on for its page.
    reducedMotion: 'reduce',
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
    // They time what a person waits for with motion, as most people have it. And with no trace:
    // its snapshots of the page, taken around each action, run on the page's own thread, 5 to
    // 20 ms each at feed-many-jobs' 4x throttling, so the frames they took were counted as the
    // list's.
    {
      name: 'timed',
      grep: TIMED,
      testIgnore: [...ELSEWHERE],
      use: { reducedMotion: 'no-preference', trace: 'off' },
    },
    { name: 'chromium', grepInvert: TIMED, testIgnore: [...ELSEWHERE], ...shardFiles },
    // Firefox runs a smoke test of the main flows (SPEC 6) in stock Firefox, over WebDriver BiDi.
    { name: 'firefox', testMatch: '**/*.firefox.spec.ts', testIgnore: '**/release/**' },
    // `pnpm release` makes the zips, then this checks each one installs (SPEC 6).
    { name: 'release', testMatch: '**/release/*.spec.ts' },
  ],
});
