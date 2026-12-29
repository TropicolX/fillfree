// Finds employers' own careers sites in a crawl of the web, a share of it on each of a few machines,
// for `pnpm jobs:sites` to add to the ones there are.
//
// Run: pnpm jobs:crawled <folder> <crawl> <share>
// Its index says which pages look like a job's (`crawl-pages.ts`), and a few of each site's are opened
// as the crawl read them, to see whether they have one, whose, and how their addresses are written. No
// site is asked for anything here. What a share finds is written to a file of its own in the folder's
// `crawled/`: "CC-MAIN-2027-09.2-of-20.json".
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createWriteStream, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { isLeftOut } from './careers';
import { domainOf, shareNamed, type Share } from './careers-shares';
import { got, linesOf } from './crawl';
import { MAY_BE_JOB, sitesWithJobs, type PageAt, type WithJobs } from './crawl-pages';
import { jobOnPage } from './job-page';
import { writeWhole } from './kept-files';
import { isNamedFor } from './logo-whose';
import { shapeOf } from './site-pages';
import { careersAmong, goesBy } from './sites';
import type { Seen } from './web-data';

const ARCHIVE = 'https://data.commoncrawl.org';
/** How many of the index's files are gone through at once, and how many sites' pages are opened. */
const FILES_AT_ONCE = 3;
const SITES_AT_ONCE = 8;
/** How long to wait before asking again for what didn't come. */
const WAITS = [2000, 10_000, 30_000];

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

/** Does something with each of some, a few at once. */
async function each<T>(all: readonly T[], atOnce: number, work: (one: T) => Promise<void>) {
  const waiting = [...all];
  const go = async () => {
    for (let one = waiting.shift(); one !== undefined; one = waiting.shift()) await work(one);
  };
  await Promise.all(Array.from({ length: atOnce }, go));
}

/** The files of a crawl's index. */
async function filesOf(crawl: string, send: typeof fetch): Promise<string[]> {
  const list = await got(`${ARCHIVE}/crawl-data/${crawl}/cc-index.paths.gz`, send);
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

/** A page as the crawl read it, after what the crawl and the site said of it. */
async function opened({ file, from, length }: PageAt, send: typeof fetch): Promise<string> {
  const range = `bytes=${String(from)}-${String(from + length - 1)}`;
  const answer = await got(`${ARCHIVE}/${file}`, send, range);
  return gunzipSync(await answer.arrayBuffer()).toString('utf8');
}

/** What a few of a site's pages have of its jobs, each as the crawl read it. */
async function seenOn(
  { host, some }: WithJobs,
  open: (page: PageAt) => Promise<string>,
): Promise<Seen> {
  const seen: Seen = { host, page: '', jobs: 0, companies: new Map(), shapes: new Map() };
  const count = (counts: Map<string, number>, name: string) => {
    counts.set(name, (counts.get(name) ?? 0) + 1);
  };
  for (const page of some) {
    const job = jobOnPage(await open(page));
    if (job === undefined) continue;
    seen.page = page.address;
    seen.jobs += 1;
    count(seen.shapes, shapeOf(page.address));
    if (job.company !== '') count(seen.companies, job.company.toLowerCase());
  }
  return seen;
}

/**
 * Whether the few jobs seen on a site can be one employer's own: all under one name, or one of them
 * under the site's. A job board has another company on nearly every page. A site whose pages name
 * nobody, or have no jobs, isn't one.
 */
function canBeItsOwn({ host, companies }: Seen): boolean {
  const names = [...companies.keys()];
  const [domain = ''] = domainOf(host).split('.');
  return new Set(names.map(goesBy)).size === 1 || names.some((name) => isNamedFor(domain, name));
}

/** Looks through a share of a crawl, and says how it went. */
export async function findCrawled(
  folder: string,
  crawl: string,
  share: Share,
  send: typeof fetch = fetch,
): Promise<string> {
  const files = (await filesOf(crawl, send)).filter((_, i) => i % share.of === share.at - 1);
  const seen: Seen[] = [];
  let [looked, unread] = [0, 0];
  const open = (page: PageAt) =>
    inTheEnd(() => opened(page, send)).catch(() => {
      // One page less to tell by.
      unread += 1;
      return '';
    });
  await each(files, FILES_AT_ONCE, async (file) => {
    const sites = (await sitesIn(file, send)).filter(({ host }) => !isLeftOut(host));
    looked += sites.length;
    await each(sites, SITES_AT_ONCE, async (site) => {
      const one = await seenOn(site, open);
      if (canBeItsOwn(one)) seen.push(one);
    });
  });
  const found = careersAmong(seen);
  mkdirSync(join(folder, 'crawled'), { recursive: true });
  const name = `${crawl}.${String(share.at)}-of-${String(share.of)}`;
  writeWhole(join(folder, 'crawled', `${name}.json`), found);
  return (
    `${name}: ${String(Object.keys(found).length)} careers sites of the ${String(looked)} with ` +
    `pages like a job’s, in ${String(files.length)} files; ${String(unread)} pages unread`
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder, crawl, words = ''] = process.argv.slice(2);
  const share = shareNamed(words);
  if (folder === undefined || crawl === undefined || share === undefined) {
    console.error('Which folder, and which share of which crawl? "jobs CC-MAIN-2027-09 2-of-20"');
    process.exit(2);
  }
  console.log(await findCrawled(folder, crawl, share));
}
