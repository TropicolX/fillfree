// Finds employers' own careers sites among those with pages that look like jobs', or like a list of
// them, in a crawl of the web, for `pnpm jobs:sites` to add to the ones there are, and the employers
// with a board that those lists link to, for `pnpm jobs:find`.
//
// Run: pnpm jobs:crawl-careers <folder> <crawl>
// The folder's `pages/` has the sites (`crawl-index.ts`). One with pages like jobs' is taken as it is:
// `careers.ts` goes through the site itself, and finds out whether it has any, and whose they are. Of
// one with only a list, the list is opened as the crawl read it, to see whether it links to jobs by
// the titles on the board (`job-links.ts`), from the folder's `titles.json`. Without those, such sites
// wait. No site is asked for anything here.
// The archive's pace (`ask.ts`) makes it hours, so a run opens as many as it has time for. The rest
// wait in the folder's `waiting/` for the next, which `more=true` in GITHUB_OUTPUT says can go on at
// once: a run that ended for anything else would get no further. What's been found so far is in its
// "CC-MAIN-2027-09.json" and, for the employers linked to, in its `links/` (`page-links.ts`).
import { appendFileSync, existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addressesOn } from '../../src/boards/on-page';
import { isForOthers } from './agency';
import { boardAsker, OUT_OF_TIME, type Ask } from './ask';
import { ARCHIVE, whoseAre } from './crawl';
import type { PageAt, WithJobs } from './crawl-pages';
import { bare } from './hosts';
import { jobLinksOn } from './job-links';
import { readEntries, writeEntries, writeWhole } from './kept-files';
import { readTitles, type Titles } from './known-titles';
import { readLinks, writeLinks } from './page-links';
import type { Sites } from './sites';

const HOUR = 60 * 60 * 1000;
/** How long a run goes on opening lists. */
const LONGEST = 5 * HOUR;
/** How many are opened at once, all of them at the archive's pace. */
const AT_ONCE = 4;
/** How often what's been found is written, in case the run is cut short. */
const WRITTEN_EVERY = 10 * 60 * 1000;

/** The sites that are still to be looked at, by their hosts: those left, and those just found. */
function readWaiting(folder: string): Map<string, WithJobs> {
  const just = new Map<string, WithJobs>();
  const found = join(folder, 'pages');
  for (const file of existsSync(found) ? readdirSync(found) : []) {
    for (const site of JSON.parse(readFileSync(join(found, file), 'utf8')) as WithJobs[]) {
      // One whose pages are at the end of a file of the index and the start of the next is in both.
      const { pages = 0 } = just.get(site.host) ?? {};
      just.set(site.host, { ...site, pages: pages + site.pages });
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

/** A site with a list of its jobs, and where the crawl has it. */
interface Listed {
  host: string;
  list: PageAt;
}

/** Whether a site's list links to jobs, and those are its own. Each address on it is noted. */
async function hasJobs(
  { list }: Listed,
  titles: Titles,
  ask: Ask,
  note: (address: string) => void,
): Promise<boolean | Unread> {
  const read = await opened(list, ask);
  if (typeof read !== 'string') return read;
  for (const address of addressesOn(read)) note(address);
  return jobLinksOn([{ at: list.address, markup: read }], titles).size > 0 && !isForOthers(read);
}

/** What a list says can be anything, and one that can't be read mustn't stop the others. */
const broken = (error: unknown): Unread => ({ why: String(error), isForGood: true });

export interface Went {
  /** How it went, for the log. */
  said: string;
  /** Whether it was its time that ended it, with more to open. */
  isOutOfTime: boolean;
}

/** Goes through the sites that wait in a folder. */
export async function findCareers(folder: string, crawl: string, ask: Ask): Promise<Went> {
  const at = join(folder, `${crawl}.json`);
  const found = existsSync(at)
    ? (JSON.parse(readFileSync(at, 'utf8')) as Sites['sites'])
    : ({} satisfies Sites['sites']);
  const known = new Set(Object.keys(found).map(bare));
  const links = whoseAre(readLinks(folder, crawl));
  const titles = readTitles(folder);
  const waiting = readWaiting(folder);
  const all = waiting.size;
  const reasons = new Map<string, number>();

  // Answered with "www." and without, it's one site.
  const isKnown = (host: string) => known.has(bare(host));
  /** Has a site among those found, with nothing of how its jobs' pages are written. */
  const take = (host: string) => {
    if (isKnown(host)) return;
    found[host] = [];
    known.add(bare(host));
  };
  for (const [host, { pages }] of waiting) {
    if (pages === 0) continue;
    take(host);
    waiting.delete(host);
  }

  const save = () => {
    writeWhole(at, found);
    writeLinks(folder, crawl, links.seen());
    writeEntries(join(folder, 'waiting'), waiting);
    rmSync(join(folder, 'pages'), { recursive: true, force: true });
  };
  save();
  let written = Date.now();
  const withList = waiting.size;

  const look = async (site: Listed, by: Titles) => {
    const its = isKnown(site.host) ? false : await hasJobs(site, by, ask, links.add).catch(broken);
    if (typeof its !== 'boolean') {
      reasons.set(its.why, (reasons.get(its.why) ?? 0) + 1);
      if (its.isForGood !== true) return;
    }
    if (its === true) take(site.host);
    waiting.delete(site.host);
    if (Date.now() - written < WRITTEN_EVERY) return;
    save();
    written = Date.now();
  };
  const listed = [...waiting.values()].flatMap(({ host, list }) => (list ? [{ host, list }] : []));
  // Each takes the next one there is.
  const due = listed.values();
  const work = async (by: Titles) => {
    for (const site of due) await look(site, by);
  };
  if (titles !== undefined) await Promise.all(Array.from({ length: AT_ONCE }, () => work(titles)));
  save();
  // So that a folder with nothing left to open says so.
  if (waiting.size === 0) rmSync(join(folder, 'waiting'), { recursive: true });
  const { employers, sites } = links.seen();
  const said = [
    `${crawl}: ${String(Object.keys(found).length)} careers sites`,
    `  ${String(all - withList)} of the ${String(all)} sites that waited have pages like a job’s`,
    `  ${String(withList - waiting.size)} of the ${String(withList)} with only a list were looked at`,
    `  The lists link to ${String(employers.length)} employers with a board, and to ` +
      `${String(sites.length)} on job systems`,
    ...[...reasons].map(([why, many]) => `  ${why}: ${String(many)}`),
  ].join('\n');
  return { said, isOutOfTime: reasons.has(OUT_OF_TIME) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder, crawl] = process.argv.slice(2);
  if (folder === undefined || crawl === undefined) {
    console.error('Which folder, and which crawl? "crawled CC-MAIN-2027-09"');
    process.exit(2);
  }
  const asker = boardAsker(fetch, undefined, Date.now() + LONGEST);
  const { said, isOutOfTime } = await findCareers(folder, crawl, asker);
  console.log(said);
  const output = process.env['GITHUB_OUTPUT'];
  if (isOutOfTime && output !== undefined) appendFileSync(output, 'more=true\n');
}
