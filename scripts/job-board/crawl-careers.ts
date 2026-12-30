// Finds employers' own careers sites among those with pages that look like jobs', or like a list of
// them, in a crawl of the web, for `pnpm jobs:sites` to add to the ones there are, and the employers
// with a board that those pages link to, for `pnpm jobs:find`.
//
// Run: pnpm jobs:crawl-careers <folder> <crawl>
// The folder's `pages/` has the sites (`crawl-index.ts`). A few of each one's pages are opened as the
// crawl read them, to see whether they have a job, whose, and how their addresses are written: no
// site is asked for anything here. The archive's pace for that (`ask.ts`) makes it hours, so a run
// opens as many as it has time for, the sites with the most pages first. The rest wait in the folder's
// `waiting/` for the next, and what's been found so far is in its "CC-MAIN-2027-09.json" and, for the
// employers linked to, in its `links/` (`page-links.ts`). A site whose page may have a job in its words
// alone is noted in its `headings/`, with what the page says it's about (`page-heading.ts`).
// Where the crawl has only a site's list, it's one if that links to jobs by the titles on the board
// (`job-links.ts`), from the folder's `titles.json`. Without those, such sites go on waiting.
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addressesOn } from '../../src/boards/on-page';
import { isForOthers } from './agency';
import { boardAsker, type Ask } from './ask';
import { domainOf } from './careers-shares';
import { ARCHIVE, whoseAre } from './crawl';
import type { PageAt, WithJobs } from './crawl-pages';
import { jobLinksOn } from './job-links';
import { jobOnPage } from './job-page';
import { readEntries, writeEntries, writeWhole } from './kept-files';
import { readTitles, type Titles } from './known-titles';
import { isNamedFor } from './logo-whose';
import { headingAt, readHeadings, writeHeadings } from './page-heading';
import { readLinks, writeLinks } from './page-links';
import { shapeOf } from './site-pages';
import { bare, careersAmong, goesBy, type Sites } from './sites';
import type { Seen } from './web-data';

const HOUR = 60 * 60 * 1000;
/** How long a run goes on opening pages. */
const LONGEST = 5 * HOUR;
/** How many sites' pages are opened at once, all of them at the archive's pace. */
const AT_ONCE = 4;
/** How often what's been found is written, in case the run is cut short. */
const WRITTEN_EVERY = 10 * 60 * 1000;

/** The sites whose pages are still to be opened, by their hosts: those left, and those just found. */
function readWaiting(folder: string): Map<string, WithJobs> {
  const just = new Map<string, WithJobs>();
  const found = join(folder, 'pages');
  for (const file of existsSync(found) ? readdirSync(found) : []) {
    for (const site of JSON.parse(readFileSync(join(found, file), 'utf8')) as WithJobs[]) {
      // One whose pages are at the end of a file of the index and the start of the next is in both.
      const { pages = 0, some = [] } = just.get(site.host) ?? {};
      const both = { pages: pages + site.pages, some: [...some, ...site.some].slice(0, 3) };
      just.set(site.host, { ...site, ...both });
    }
  }
  // The index can have been gone through again: a site that was left has the same pages in it.
  return new Map([...readEntries<WithJobs>(join(folder, 'waiting')), ...just]);
}

/** Why something couldn't be read, and whether it would go the same way the next time. */
interface Unread {
  why: string;
  isForGood?: true;
}

/** A page as the crawl read it, after what the crawl and the site said of it. */
async function opened({ file, from, length }: PageAt, ask: Ask): Promise<string | Unread> {
  const answer = await ask(`${ARCHIVE}/${file}`, 'file', { bytes: [from, from + length - 1] });
  if (answer.kind === 'failed') return answer;
  return answer.kind === 'answered' ? String(answer.data) : '';
}

/** What's to be noted of a site's pages, beside its jobs. */
interface Noted {
  /** Each address on them. */
  linked: (address: string) => void;
  /** The heading of the first, where that has no job by its data and says what its address says. */
  headed: (address: string, heading: string) => void;
}

/** What a few of a site's pages have of its jobs. Without one on the first, no more are opened. */
async function seenOn(
  { host, some }: WithJobs,
  ask: Ask,
  { linked, headed }: Noted,
): Promise<Seen | Unread> {
  const seen: Seen = { host, page: '', jobs: 0, companies: new Map(), shapes: new Map() };
  const count = (counts: Map<string, number>, name: string) => {
    counts.set(name, (counts.get(name) ?? 0) + 1);
  };
  for (const page of some) {
    const read = await opened(page, ask);
    if (typeof read !== 'string') return read;
    for (const address of addressesOn(read)) linked(address);
    const job = jobOnPage(read);
    if (job === undefined && seen.jobs === 0) {
      const heading = headingAt(page.address, read);
      if (heading !== undefined) headed(page.address, heading);
      return seen;
    }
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

/** The site itself, as what's found of it, where its own jobs are on the pages the crawl has. */
async function foundOn(
  site: WithJobs,
  titles: Titles | undefined,
  ask: Ask,
  noted: Noted,
): Promise<{ sites: Sites['sites'] } | Unread> {
  const { host, pages, list } = site;
  if (pages > 0 || list === undefined || titles === undefined) {
    const seen = await seenOn(site, ask, noted);
    if ('why' in seen) return seen;
    return { sites: canBeItsOwn(seen) ? careersAmong([seen]) : {} };
  }
  const read = await opened(list, ask);
  if (typeof read !== 'string') return read;
  for (const address of addressesOn(read)) noted.linked(address);
  const links = jobLinksOn([{ at: list.address, markup: read }], titles);
  // How its jobs' pages are written is for those with data on them.
  return { sites: links.size > 0 && !isForOthers(read) ? { [host]: [] } : {} };
}

/** What a site's pages say can be anything, and one that can't be read mustn't stop the others. */
const broken = (error: unknown): Unread => ({ why: String(error), isForGood: true });

/** Opens some pages of the sites that wait in a folder, and says how it went. */
export async function findCareers(folder: string, crawl: string, ask: Ask): Promise<string> {
  const at = join(folder, `${crawl}.json`);
  const found = existsSync(at)
    ? (JSON.parse(readFileSync(at, 'utf8')) as Sites['sites'])
    : ({} satisfies Sites['sites']);
  const known = new Set(Object.keys(found).map(bare));
  const links = whoseAre(readLinks(folder, crawl));
  const headings = readHeadings(folder, crawl);
  const titles = readTitles(folder);
  const waiting = readWaiting(folder);
  const all = waiting.size;
  const reasons = new Map<string, number>();

  const save = () => {
    writeWhole(at, found);
    writeLinks(folder, crawl, links.seen());
    writeHeadings(folder, crawl, headings);
    writeEntries(join(folder, 'waiting'), waiting);
    rmSync(join(folder, 'pages'), { recursive: true, force: true });
  };
  save();
  let written = Date.now();

  const look = async (site: WithJobs) => {
    // Answered with "www." and without, it's one site: the other can be found while this one is read.
    const isKnown = () => known.has(bare(site.host));
    const noted = {
      linked: links.add,
      headed: (address: string, heading: string) => {
        headings[site.host] = [address, heading];
      },
    };
    const its = isKnown() ? { sites: {} } : await foundOn(site, titles, ask, noted).catch(broken);
    if ('why' in its) {
      reasons.set(its.why, (reasons.get(its.why) ?? 0) + 1);
      if (its.isForGood) waiting.delete(site.host);
      return;
    }
    waiting.delete(site.host);
    if (!isKnown()) {
      Object.assign(found, its.sites);
      for (const host of Object.keys(its.sites)) known.add(bare(host));
    }
    if (Date.now() - written < WRITTEN_EVERY) return;
    save();
    written = Date.now();
  };
  const due = [...waiting.values()]
    .filter(({ pages }) => pages > 0 || titles !== undefined)
    .toSorted((a, b) => b.pages - a.pages);
  const work = async () => {
    for (let site = due.shift(); site !== undefined; site = due.shift()) await look(site);
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  save();
  // So that a folder with nothing left to open says so.
  if (waiting.size === 0) rmSync(join(folder, 'waiting'), { recursive: true });
  const { employers, sites } = links.seen();
  return [
    `${crawl}: ${String(Object.keys(found).length)} careers sites; ${String(all - waiting.size)} ` +
      `of the ${String(all)} sites that waited were looked at`,
    `  Their pages link to ${String(employers.length)} employers with a board, and to ` +
      `${String(sites.length)} on job systems`,
    `  ${String(Object.keys(headings).length)} with no job by their data have a page whose heading ` +
      'says what its address says',
    ...[...reasons].map(([why, many]) => `  ${why}: ${String(many)}`),
  ].join('\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder, crawl] = process.argv.slice(2);
  if (folder === undefined || crawl === undefined) {
    console.error('Which folder, and which crawl? "crawled CC-MAIN-2027-09"');
    process.exit(2);
  }
  console.log(await findCareers(folder, crawl, boardAsker(fetch, undefined, Date.now() + LONGEST)));
}
