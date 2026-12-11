/*
 * Which Node test files run isolated, each in a module graph of its own (`vitest.config.ts`). The
 * rest share one graph a worker: on CI's runner nearly half the Node tests' time went on each file
 * importing its modules again, and locally the suite took 30 seconds isolated and about 6 split
 * like this. A file that touches state a worker keeps from one file to the next still runs alone,
 * found by what it names: the fake IndexedDB, WXT's fake browser, the logger's sink, or one of the
 * browser's APIs. So does a file that mocks a module, as a mock takes only in a graph that hasn't
 * loaded the module yet.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';

/** Where the Node project's test files are, as `vitest.config.ts` includes them. */
const DIRS = ['src', 'lint', 'scripts'];

/** What a test file names when it touches state its worker keeps, or mocks a module. */
const SHARED_STATE = /fake-indexeddb|fakeBrowser|setLogSink|\bbrowser\.[a-z]+\.|\bvi\.mock\(/;

/** The Node test files under `root` that touch shared state, from the root, in order. */
export function isolatedTests(root: string): string[] {
  return DIRS.flatMap((dir) =>
    readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' })
      .map((file) => `${dir}/${file.split(sep).join('/')}`)
      .filter((file) => /\.test\.tsx?$/.test(file) && !file.endsWith('.browser.test.ts'))
      .filter((file) => SHARED_STATE.test(readFileSync(join(root, file), 'utf8'))),
  ).sort();
}
