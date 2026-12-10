import { describe, expect, it } from 'vitest';
import { durationsFrom } from './e2e-durations';
import { START_SECONDS } from './e2e-shards';

/** A line of `gh run view --log`: the job, the step, the time and what the step wrote. */
const logged = (line: string) =>
  `End-to-end tests in Chromium (1/8)\tRun pnpm exec playwright test\t2026-12-10T07:24:43.6Z ${line}`;

describe('the times from CI’s logs', () => {
  it('sum each file’s passed tests, averaged over the runs, with their starts', () => {
    const first = [
      '  \x1b[32m✓\x1b[39m    1 [chromium] › e2e/a.spec.ts:3:5 › one (2.0s)',
      '  ✓    2 [chromium] › e2e/a.spec.ts:9:5 › a group › two (500ms)',
      '  ✘    3 [chromium] › e2e/b.spec.ts:1:1 › fails (30.0s)',
      '  ✓    4 [chromium] › e2e/c.spec.ts:1:1 › long (1.5m)',
      '  ✓    5 [firefox] › e2e/d.firefox.spec.ts:1:1 › elsewhere (3.0s)',
    ].map(logged);
    const second = ['  ✓    1 [chromium] › e2e/a.spec.ts:3:5 › one (4.0s)'].map(logged);

    expect(durationsFrom([first.join('\n'), second.join('\n')])).toEqual({
      'a.spec.ts': Math.round((3 + 0.5 + 2 * START_SECONDS) * 10) / 10,
      'c.spec.ts': Math.round((90 + START_SECONDS) * 10) / 10,
    });
  });

  it('give a spec file no test ran none', () => {
    const log = logged('  ✓    1 [chromium] › e2e/a.spec.ts:3:5 › one (2.0s)');
    expect(durationsFrom([log], ['a.spec.ts', 'live.spec.ts'])).toEqual({
      'a.spec.ts': Math.round((2 + START_SECONDS) * 10) / 10,
      'live.spec.ts': 0,
    });
  });

  it('keep tests apart that share a line, as a loop’s do', () => {
    const log = [
      '  ✓    1 [chromium] › e2e/a.spec.ts:7:5 › Lever, with AI (10.0s)',
      '  ✓    2 [chromium] › e2e/a.spec.ts:7:5 › Lever, without AI (10.0s)',
    ].map(logged);
    expect(durationsFrom([log.join('\n')])).toEqual({
      'a.spec.ts': Math.round((20 + 2 * START_SECONDS) * 10) / 10,
    });
  });
});
