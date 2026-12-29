import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createWriteStream, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { gunzipSync } from 'node:zlib';
import { ARCHIVE, got, linesOf } from './crawl';

/*
 * How the archive's long lists are read: hundreds of gigabytes, in files that are asked for whole, which
 * is what it's made for. Nearly all of their lines are thrown away unread, by a tool that goes through
 * a file many times as fast as Node.
 */

/** How long to wait before asking again for one that didn't come: the archive asks for ten seconds. */
const WAITS = [10_000, 30_000, 60_000];

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** What an attempt gives, or fails with once it's been made a few times. */
async function inTheEnd<T>(attempt: () => Promise<T>, waits = WAITS): Promise<T> {
  const [wait, ...rest] = waits;
  try {
    return await attempt();
  } catch (error) {
    if (wait === undefined) throw error;
    await sleep(wait);
    return inTheEnd(attempt, rest);
  }
}

/** The files that one of the archive's lists of them names, which ends in ".paths.gz". */
export async function pathsIn(list: string, send: typeof fetch): Promise<string[]> {
  const answer = await inTheEnd(() => got(`${ARCHIVE}/${list}`, send));
  const paths = gunzipSync(await answer.arrayBuffer()).toString('utf8');
  return paths.split('\n').filter(Boolean);
}

/** The lines of a file that a tool lets by, such as `grep`. */
async function* linesBy(tool: readonly string[], path: string): AsyncGenerator<string> {
  // `grep` ends with 1 where there are none, which is no failure.
  const search = 'gzip -dc "$0" | { LC_ALL=C "$@" || [ $? = 1 ]; }';
  const found = spawn('bash', ['-o', 'pipefail', '-c', search, path, ...tool], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const ended = once(found, 'close');
  yield* linesOf(found.stdout);
  const [code] = (await ended) as [number | null];
  if (code !== 0) throw new Error(`Couldn’t look through ${path}`);
}

/** What's read from the lines of one of the archive's files that a tool lets by. */
export async function readBy<T>(
  tool: readonly string[],
  file: string,
  read: (lines: AsyncIterable<string>) => Promise<T>,
  send: typeof fetch,
): Promise<T> {
  const folder = mkdtempSync(join(tmpdir(), 'crawl-'));
  const path = join(folder, 'lines.gz');
  try {
    // Whole before it's read: one cut short is asked for again.
    await inTheEnd(async () => {
      const { body } = await got(`${ARCHIVE}/${file}`, send);
      if (body !== null) await pipeline(body, createWriteStream(path));
    });
    return await read(linesBy(tool, path));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** How many files are asked for at once. */
const AT_ONCE = 3;

/** Reads some files, a few at once, until one fails: then no more of them are asked for. */
export async function eachOf(files: readonly string[], read: (file: string) => Promise<void>) {
  const waiting = [...files];
  const work = async () => {
    for (let file = waiting.shift(); file !== undefined; file = waiting.shift()) {
      await read(file).catch((error: unknown) => {
        waiting.length = 0;
        throw error;
      });
    }
  };
  // The files in hand are let come to their end, or what's there of them would be left behind.
  const ended = await Promise.allSettled(Array.from({ length: AT_ONCE }, work));
  for (const one of ended) if (one.status === 'rejected') throw one.reason;
}
