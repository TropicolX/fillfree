// Writes scripts/ci/e2e-durations.json, the times e2e-shards.ts splits the Chromium tests by,
// from CI runs' logs: each test's time as Playwright's list reporter gave it, averaged over the
// runs given, as runners differ, then summed by spec file with each test's start.
//
// Run: pnpm ci:e2e-durations <run id>[/<attempt>]... (it reads the logs through `gh`)
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromiumSpecs, type Durations, START_SECONDS } from './e2e-shards.ts';

/** A test that passed in Chromium, as the list reporter writes it, with what it took. */
const PASSED =
  /✓\s+\d+\s+\[chromium\] › e2e\/([^:]+):(\d+):\d+ › (.+) \((\d+(?:\.\d+)?)(ms|s|m)\)\s*$/;

const SECONDS = { ms: 0.001, s: 1, m: 60 } as const;

/** A terminal colour, which the logs keep around the reporter's marks. */
const COLOUR = new RegExp(`${String.fromCharCode(27)}\\[[\\d;]*m`, 'g');

/** Each test's seconds in one run's log, by its file, line and title. */
function testsIn(log: string): Map<string, { file: string; seconds: number }> {
  const tests = new Map<string, { file: string; seconds: number }>();
  for (const line of log.replace(COLOUR, '').split('\n')) {
    const match = PASSED.exec(line);
    if (match === null) continue;
    const [, file = '', at = '', title = '', amount = '', unit = 's'] = match;
    tests.set(`${file}:${at} › ${title}`, {
      file,
      seconds: Number(amount) * SECONDS[unit as keyof typeof SECONDS],
    });
  }
  return tests;
}

/**
 * Each spec file's time from these runs' logs: its tests' average times and their starts. One of
 * `specs` the runs ran no test of, as the live checks without their key, takes none.
 */
export function durationsFrom(logs: readonly string[], specs: readonly string[] = []): Durations {
  const runs = new Map<string, { file: string; seconds: number[] }>();
  for (const log of logs) {
    for (const [test, { file, seconds }] of testsIn(log)) {
      const seen = runs.get(test) ?? { file, seconds: [] };
      seen.seconds.push(seconds);
      runs.set(test, seen);
    }
  }
  const files = new Map<string, number>(specs.map((file) => [file, 0]));
  for (const { file, seconds } of runs.values()) {
    const average = seconds.reduce((sum, one) => sum + one, 0) / seconds.length;
    files.set(file, (files.get(file) ?? 0) + average + START_SECONDS);
  }
  return Object.fromEntries(
    [...files]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([file, seconds]) => [file, Math.round(seconds * 10) / 10]),
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const runs = process.argv.slice(2);
  if (runs.length === 0) throw new Error('Name the CI runs to read: <run id>[/<attempt>]...');
  const logs = runs.map((run) => {
    const [id = '', attempt] = run.split('/');
    const args = ['run', 'view', id, '--log', ...(attempt ? ['--attempt', attempt] : [])];
    return execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  });
  const durations = durationsFrom(logs, chromiumSpecs());
  writeFileSync(
    resolve(import.meta.dirname, 'e2e-durations.json'),
    `${JSON.stringify(durations, null, 2)}\n`,
  );
  process.stdout.write(`${String(Object.keys(durations).length)} spec files timed.\n`);
}
