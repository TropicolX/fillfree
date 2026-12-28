// Finds employers' own careers sites, for a folder's `sites.json`.
//
// Run: pnpm jobs:sites <folder>
// They're picked from what pages told search engines in a crawl of the web (`web-data.ts`). The names
// of its files that have been read are kept with the sites, so once they all are there's nothing more
// to do. No site is asked for anything here.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { postingAt } from '../../src/boards/posting';
import { isAgencyName } from './agency';
import { writeWhole } from './kept-files';
import { PARTS, sitesIn, type Seen } from './web-data';

const Sites = z.object({
  /** The files that have been read. */
  read: z.array(z.string()),
  /** The sites, by their hosts. */
  hosts: z.array(z.string()),
});
type Sites = z.infer<typeof Sites>;

const at = (folder: string) => join(folder, 'sites.json');
/** What a folder has of them: nothing yet where it has no file. */
export const readSites = (folder: string): Sites =>
  existsSync(at(folder))
    ? Sites.parse(JSON.parse(readFileSync(at(folder), 'utf8')))
    : { read: [], hosts: [] };

/** First words that many companies' names share, in the languages boards were seen to have them in. */
const COMMON =
  /^(?:an|client|confidential|công|empresa|for|hire|hiring|https?|job|our|state|the|university|บริษัท|.)$/u;
/**
 * What a company goes by, near enough: the first word of its name, or all of it where that's a common
 * one. An employer's own companies share it: "Kelpline GmbH" and "Kelpline Ports (France) SAS".
 */
function goesBy(company: string): string {
  const [first = company] = company.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  return COMMON.test(first) ? company : first;
}

/** How many names one employer's jobs are under at most, as parts of it have names of their own. */
const FEW = 3;
/** The share of a site's jobs that are under one name where it has more: the site is still its own. */
const MOST = 0.8;

/** Where a page says who's hiring by an address alone: "recruiting.kelpline.example" is no name. */
const ADDRESS = /^<?https?:/;

/** How many jobs are under some companies' names. */
const inAll = (companies: Iterable<readonly [company: string, many: number]>): number =>
  [...companies].reduce((sum, [, many]) => sum + many, 0);

/**
 * Whether a site's jobs are one employer's, and not a job board's or an agency's, as far as names can
 * tell. One that names no company is let through: of the 25 biggest such, about half are an
 * employer's, that takes it as plain. A job is only kept where its page says who's hiring, so a board
 * like that gives none.
 */
export function isOneEmployers({ jobs, companies }: Pick<Seen, 'jobs' | 'companies'>): boolean {
  const agencies = inAll(
    [...companies].filter(([name]) => !ADDRESS.test(name) && isAgencyName(name)),
  );
  if (agencies > 0 && agencies >= inAll(companies) / 2) return false;
  const names = [...Map.groupBy(companies, ([company]) => goesBy(company)).values()].map(inAll);
  return names.length <= FEW || Math.max(...names) > jobs * MOST;
}

/** A host without the "www." that many answer with and without. */
export const bare = (host: string): string => host.replace(/^www\./, '');

/**
 * The careers sites among those a crawl saw: one employer's, with a software job then, and not on a
 * hiring board there's a reader for. One seen with "www." and without is the one that had more.
 */
export function careersAmong(seen: readonly Seen[]): string[] {
  const theirs = seen.filter(
    (site) =>
      site.software > 0 &&
      isOneEmployers(site) &&
      postingAt(site.page.replace(/^http:/, 'https:')) === undefined,
  );
  return [...Map.groupBy(theirs, ({ host }) => bare(host)).values()].flatMap((twins) =>
    twins
      .toSorted((a, b) => b.software - a.software)
      .slice(0, 1)
      .map(({ host }) => host),
  );
}

/** Reads the files a folder hasn't yet into its `sites.json`, and says how many sites each had. */
export async function findSites(
  folder: string,
  say: (line: string) => void,
  send: typeof fetch = fetch,
): Promise<void> {
  const sites = readSites(folder);
  // One after another: asked for several at once, their server refuses.
  for (const part of PARTS.filter((one) => !sites.read.includes(one))) {
    const found = careersAmong(await sitesIn(part, send));
    sites.read.push(part);
    sites.hosts.push(...found);
    // After each, so one that fails loses nothing of those before it.
    writeWhole(at(folder), sites);
    say(`${part}: ${String(found.length)} careers sites, ${String(sites.hosts.length)} in all`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder] = process.argv.slice(2);
  if (folder === undefined) {
    console.error('Which folder? It gets sites.json.');
    process.exit(2);
  }
  await findSites(folder, (line) => {
    console.log(line);
  });
}
