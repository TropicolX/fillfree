// The runner's memory while a browser's unit tests run: each second, how much the system still has
// and how much the browser's processes hold, then the least it had and the most the browser held.
// A page that crashes with "this can happen if the browser ran out of memory" can then be told
// from one that crashed for another cause.
//
// Run: pnpm ci:memory watch <file>   (in the background, until the job ends)
//      pnpm ci:memory report <file>
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

/** What `/proc/meminfo` says the system has in all, and has still to give, in megabytes. */
export function memoryOf(meminfo: string): { totalMb: number; availableMb: number } {
  const kb = (name: string) => Number(new RegExp(`^${name}:\\s+(\\d+) kB`, 'm').exec(meminfo)?.[1]);
  return {
    totalMb: Math.round(kb('MemTotal') / 1024),
    availableMb: Math.round(kb('MemAvailable') / 1024),
  };
}

/**
 * Process names a browser's own processes go by on Linux: Firefox's ("firefox", "Web Content",
 * "Isolated Web Co", "WebExtensions" and its helpers) and Chromium's.
 */
const BROWSER = new RegExp(
  [
    'firefox',
    'web content',
    'isolated web',
    'webextensions',
    'socket process',
    'rdd process',
    'utility process',
    'privileged cont',
    'chrom',
    'headless_shell',
  ].join('|'),
  'i',
);

/** A process's proportional set size in kB, from its `/proc/<pid>/smaps_rollup`; none as 0. */
export const pssKbOf = (rollup: string): number =>
  Number(/^Pss:\s+(\d+) kB/m.exec(rollup)?.[1] ?? 0);

/**
 * The megabytes the browser's processes hold, found by name in `ps -e -o pid=,comm=` (names only),
 * each by its proportional set size (`pssKbOf`), so the pages they share are counted once in all,
 * not once a process.
 */
export function browserMbOf(ps: string, pssOf: (pid: number) => number): number {
  let kb = 0;
  for (const line of ps.split('\n')) {
    const match = /^\s*(\d+)\s+(.+)$/.exec(line);
    if (match !== null && BROWSER.test(match[2] ?? '')) kb += pssOf(Number(match[1]));
  }
  return Math.round(kb / 1024);
}

/** One second's sample: since the watch began, the system's megabytes left, the browser's held. */
export interface Sample {
  second: number;
  availableMb: number;
  browserMb: number;
}

/** The samples a watch wrote, one a line. */
export function samplesIn(text: string): Sample[] {
  return text.split('\n').flatMap((line) => {
    const [second, availableMb, browserMb] = line.trim().split(' ').map(Number);
    return second === undefined ||
      availableMb === undefined ||
      browserMb === undefined ||
      [second, availableMb, browserMb].some(Number.isNaN)
      ? []
      : [{ second, availableMb, browserMb }];
  });
}

/** What the runner had, the least it had left and the most the browser held, each with when. */
export function report(samples: readonly Sample[], totalMb: number, cores: number): string {
  const first = samples[0];
  if (first === undefined)
    return `The runner has ${String(totalMb)} MB and ${String(cores)} cores; nothing was sampled.`;
  const least = samples.reduce(
    (low, each) => (each.availableMb < low.availableMb ? each : low),
    first,
  );
  const most = samples.reduce(
    (high, each) => (each.browserMb > high.browserMb ? each : high),
    first,
  );
  return [
    `The runner has ${String(totalMb)} MB and ${String(cores)} cores; ` +
      `${String(samples.length)} seconds sampled.`,
    `Least left: ${String(least.availableMb)} MB, at ${String(least.second)}s.`,
    `Most the browser held (PSS): ${String(most.browserMb)} MB, at ${String(most.second)}s.`,
  ].join('\n');
}

function watch(file: string) {
  writeFileSync(file, '');
  const began = Date.now();
  setInterval(() => {
    const { availableMb } = memoryOf(readFileSync('/proc/meminfo', 'utf8'));
    const ps = execFileSync('ps', ['-e', '-o', 'pid=,comm='], { encoding: 'utf8' });
    // A process gone between the list and the read holds nothing.
    const pssOf = (pid: number) => {
      try {
        return pssKbOf(readFileSync(`/proc/${String(pid)}/smaps_rollup`, 'utf8'));
      } catch {
        return 0;
      }
    };
    const second = Math.round((Date.now() - began) / 1000);
    appendFileSync(
      file,
      `${String(second)} ${String(availableMb)} ${String(browserMbOf(ps, pssOf))}\n`,
    );
  }, 1000);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, file] = process.argv.slice(2);
  if (file === undefined || (command !== 'watch' && command !== 'report')) {
    console.error('Run: pnpm ci:memory <watch | report> <file>');
    process.exit(1);
  }
  if (command === 'watch') watch(file);
  else {
    const { totalMb } = memoryOf(readFileSync('/proc/meminfo', 'utf8'));
    // A watch that never began leaves no file: the report says nothing was sampled, never fails.
    const samples = existsSync(file) ? samplesIn(readFileSync(file, 'utf8')) : [];
    console.log(report(samples, totalMb, availableParallelism()));
  }
}
