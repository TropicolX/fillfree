// Finds the sites with pages that look like jobs' in a crawl of the web, a share of its index on each
// of a few machines, for `pnpm jobs:crawl-careers` to open some of those pages.
//
// Run: pnpm jobs:crawl-index <folder> <crawl> <share>
// The index is a few hundred gigabytes. Its files are asked for whole, which is what the archive is
// made for, and nearly all of their lines are thrown away unread (`crawl-pages.ts`). What a share
// finds is written to a file of its own in the folder's `pages/`: "2-of-20.json".
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createWriteStream, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { isLeftOut } from './careers';
import { shareNamed, type Share } from './careers-shares';
import { ARCHIVE, got, linesOf } from './crawl';
import { MAY_BE_JOB, sitesWithJobs, type WithJobs } from './crawl-pages';
import { writeWhole } from './kept-files';
import { isOnBoard } from './sites';

/** How many files are asked for at once. */
const AT_ONCE = 3;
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

/** The files of a crawl's index. */
async function filesOf(crawl: string, send: typeof fetch): Promise<string[]> {
  const at = `${ARCHIVE}/crawl-data/${crawl}/cc-index.paths.gz`;
  const list = await inTheEnd(() => got(at, send));
  const paths = gunzipSync(await list.arrayBuffer()).toString('utf8');
  return paths.split('\n').filter((path) => /\/cdx-\d+\.gz$/.test(path));
}

/** The lines of a file that may be of a job's page, by `grep`: what it lets by is a hundredth. */
async function* mayBeJobs(path: string): AsyncGenerator<string> {
  // It ends with 1 where there are none, which is no failure.
  const search = 'gzip -dc "$0" | { LC_ALL=C grep -aE "$1" || [ $? = 1 ]; }';
  const found = spawn('bash', ['-o', 'pipefail', '-c', search, path, MAY_BE_JOB], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const ended = once(found, 'close');
  yield* linesOf(found.stdout);
  const [code] = (await ended) as [number | null];
  if (code !== 0) throw new Error(`Couldn’t look through ${path}`);
}

/** The sites with pages that look like jobs', by one of the index's files. */
async function sitesIn(file: string, send: typeof fetch): Promise<WithJobs[]> {
  const folder = mkdtempSync(join(tmpdir(), 'crawl-'));
  const path = join(folder, 'index.gz');
  try {
    // Whole before it's read: one cut short is asked for again.
    await inTheEnd(async () => {
      const { body } = await got(`${ARCHIVE}/${file}`, send);
      if (body !== null) await pipeline(body, createWriteStream(path));
    });
    return await sitesWithJobs(mayBeJobs(path));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** Whether a site's jobs come another way, or not at all: nothing of it need be opened. */
const isRead = ({ host, some }: WithJobs) =>
  isLeftOut(host) || some.some(({ address }) => isOnBoard(address));

/** Looks through a share of a crawl's index, and says how it went. */
export async function findPages(
  folder: string,
  crawl: string,
  share: Share,
  send: typeof fetch = fetch,
): Promise<string> {
  const files = (await filesOf(crawl, send)).filter((_, i) => i % share.of === share.at - 1);
  const found: WithJobs[] = [];
  const waiting = [...files];
  const work = async () => {
    for (let file = waiting.shift(); file !== undefined; file = waiting.shift()) {
      const sites = await sitesIn(file, send).catch((error: unknown) => {
        // The share has failed, so no more of it is asked for.
        waiting.length = 0;
        throw error;
      });
      found.push(...sites.filter((site) => !isRead(site)));
    }
  };
  // The files in hand are let come to their end, or what's there of them would be left behind.
  const ended = await Promise.allSettled(Array.from({ length: AT_ONCE }, work));
  for (const one of ended) if (one.status === 'rejected') throw one.reason;
  mkdirSync(join(folder, 'pages'), { recursive: true });
  const name = `${String(share.at)}-of-${String(share.of)}`;
  writeWhole(join(folder, 'pages', `${name}.json`), found);
  const pages = found.reduce((sum, site) => sum + site.pages, 0);
  return (
    `${crawl}, ${name}: ${String(found.length)} sites with ${String(pages)} pages like a job’s, ` +
    `in ${String(files.length)} files of its index`
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder, crawl, words = ''] = process.argv.slice(2);
  const share = shareNamed(words);
  if (folder === undefined || crawl === undefined || share === undefined) {
    console.error(
      'Which folder, and which share of which crawl? "crawled CC-MAIN-2027-09 2-of-20"',
    );
    process.exit(2);
  }
  console.log(await findPages(folder, crawl, share));
}
