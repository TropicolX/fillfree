// Adds the employers that new crawls of the web saw to a folder's `employers.json` (`known.ts`).
//
// Run: pnpm jobs:find <folder>
// The crawls read are kept in `crawls.json` beside it, so the next time only newer ones are. An
// employer isn't asked for here: `pnpm jobs:collect` does that, and takes out the ones that are gone.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { keyOf } from './collect';
import { crawls, employersIn } from './crawl';
import { readKnown, writeKnown, writeWhole } from './known';

/**
 * How many crawls to read, from the newest: two years of them. Each sees only some of the
 * employers, and those since the end of 2025 hardly any of Lever's.
 */
const NEWEST = 24;

/** Adds the employers in the crawls a folder hasn't read, and says how many each had. */
export async function find(
  folder: string,
  say: (line: string) => void,
  send: typeof fetch = fetch,
): Promise<void> {
  const at = join(folder, 'crawls.json');
  const read = existsSync(at)
    ? z.array(z.string()).parse(JSON.parse(readFileSync(at, 'utf8')))
    : [];
  const known = readKnown(folder) ?? [];
  const keys = new Set(known.map(keyOf));
  for (const crawl of (await crawls(send)).slice(0, NEWEST)) {
    if (read.includes(crawl)) continue;
    const fresh = (await employersIn(crawl, send)).filter((one) => !keys.has(keyOf(one)));
    known.push(...fresh);
    fresh.forEach((one) => keys.add(keyOf(one)));
    read.push(crawl);
    // After each, so one that fails loses nothing of those before it.
    writeKnown(folder, known);
    writeWhole(at, read);
    say(`${crawl}: ${String(fresh.length)} new, ${String(known.length)} in all`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder] = process.argv.slice(2);
  if (folder === undefined) {
    console.error('Which folder? It gets employers.json and crawls.json.');
    process.exit(2);
  }
  await find(folder, (line) => {
    console.log(line);
  });
}
