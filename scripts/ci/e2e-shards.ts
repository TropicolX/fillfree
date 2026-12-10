// The Chromium end-to-end tests, split over CI's runners by how long each spec file took there,
// so each runner gets about the same time rather than the same number of tests. Playwright's own
// `--shard` splits by count in file order, which left one runner with twice the others' time.
//
// Each runner works out the whole split from the same files and times, so they agree on it without
// talking to each other. CI names its part in E2E_SHARD, as `3/8`, and playwright.config.ts runs
// only that part's files. Refresh the times from a run's logs: `pnpm ci:e2e-durations <run id>...`.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

/** The end-to-end tests' folder. */
export const E2E = resolve(import.meta.dirname, '../../e2e');

/** What Playwright takes as a test file when a project names none: its default `testMatch`. */
const TEST_FILE = /\.(spec|test)\.(c|m)?[jt]sx?$/;

/**
 * What the Chromium project leaves to other projects: stock Firefox's smoke tests, and the release
 * check. playwright.config.ts ignores these too, so the split and the project agree.
 */
export const ELSEWHERE: readonly RegExp[] = [/\.firefox\.spec\.ts$/, /[\\/]e2e[\\/]release[\\/]/];

/**
 * A test's start, on top of the time Playwright reports for it: the browser with the extension
 * starts in a fixture with its own timeout, which Playwright times apart from the test. On CI's
 * runners, four workers spent about 2.7 seconds in every 4 on tests, and the rest on starts: about
 * 1.4 seconds a test.
 */
export const START_SECONDS = 1.4;

/** Seconds each spec file took on a CI runner, its tests' starts included, by its path in e2e. */
export type Durations = Readonly<Record<string, number>>;

/** Every spec file the Chromium project runs, by its path in e2e, in order. */
export function chromiumSpecs(dir = E2E): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => TEST_FILE.test(file))
    .filter((file) => !ELSEWHERE.some((pattern) => pattern.test(join(dir, file))))
    .map((file) => file.split('\\').join('/'))
    .sort();
}

/**
 * `files` split into `total` parts of about equal time: the longest first, each to the part with
 * the least time so far. A file with no time of its own counts as the median of the files that
 * ran tests, until the times are refreshed.
 */
export function shardsOf(
  files: readonly string[],
  durations: Durations,
  total: number,
): string[][] {
  const known = files
    .map((file) => durations[file] ?? 0)
    .filter((seconds) => seconds > 0)
    .sort((a, b) => a - b);
  const median = known[Math.floor(known.length / 2)] ?? 1;
  const weighed = files
    .map((file) => ({ file, seconds: durations[file] ?? median }))
    .sort((a, b) => b.seconds - a.seconds || (a.file < b.file ? -1 : 1));
  const shards = Array.from({ length: total }, () => ({ seconds: 0, files: [] as string[] }));
  for (const { file, seconds } of weighed) {
    const lightest = shards.reduce((least, shard) =>
      shard.seconds < least.seconds ? shard : least,
    );
    lightest.files.push(file);
    lightest.seconds += seconds;
  }
  return shards.map(({ files: part }) => part.sort());
}

/** The part a shard such as `3/8` names, as its number and the whole's. */
export function parseShard(value: string): { current: number; total: number } {
  const match = /^([1-9]\d*)\/([1-9]\d*)$/.exec(value);
  const [current, total] = [Number(match?.[1]), Number(match?.[2])];
  if (match === null || current > total) {
    throw new Error(`E2E_SHARD is "${value}"; it names one part of a whole, as 3/8.`);
  }
  return { current, total };
}

/** The recorded times. */
export function recordedDurations(): Durations {
  return JSON.parse(
    readFileSync(resolve(import.meta.dirname, 'e2e-durations.json'), 'utf8'),
  ) as Durations;
}

/** The spec files the shard such as `3/8` runs, as paths from the repository's root. */
export function filesOfShard(value: string): string[] {
  const { current, total } = parseShard(value);
  const part = shardsOf(chromiumSpecs(), recordedDurations(), total)[current - 1] ?? [];
  return part.map((file) => `e2e/${file}`);
}
