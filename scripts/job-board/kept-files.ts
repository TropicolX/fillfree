import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { packOf } from '../../src/job-board/word-index';

/* What the collector keeps in a folder between its runs. */

/** Writes a file whole or not at all, wherever the script is cut short. */
export function writeWhole(path: string, data: unknown): void {
  writeFileSync(`${path}.new`, JSON.stringify(data));
  renameSync(`${path}.new`, path);
}

/**
 * How many files a folder of entries is in: what's kept by name, such as each employer's jobs. In one
 * it would be longer than the longest text Node can have. Each name is always in the same file, so
 * writing them cut short leaves some as they were and some as they are now, and none lost.
 */
const FILES = 64;
const NAMES = Array.from({ length: FILES }, (_, at) => `${String(at)}.json`);

/** The one file an earlier version wrote in place of a folder. */
const olderOf = (folder: string) => `${folder}.json`;

/** What a folder of entries holds: nothing before there's one. One it can't read is an error. */
export function readEntries<T>(folder: string): Map<string, T> {
  const older = olderOf(folder);
  const files = existsSync(older)
    ? [older]
    : existsSync(folder)
      ? readdirSync(folder)
          .filter((name) => NAMES.includes(name))
          .map((name) => join(folder, name))
      : [];
  const read = (file: string) => JSON.parse(readFileSync(file, 'utf8')) as Record<string, T>;
  return new Map(files.flatMap((file) => Object.entries(read(file))));
}

/** Has a folder of entries hold these, and nothing else. */
export function writeEntries(folder: string, entries: Iterable<readonly [string, unknown]>): void {
  mkdirSync(folder, { recursive: true });
  const byFile = Map.groupBy(entries, ([name]) => packOf(name, FILES));
  for (const [at, name] of NAMES.entries()) {
    writeWhole(join(folder, name), Object.fromEntries(byFile.get(at) ?? []));
  }
  rmSync(olderOf(folder), { force: true });
}
