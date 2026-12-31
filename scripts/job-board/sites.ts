// Finds employers' own careers sites, for a folder's `sites.json`.
//
// Run: pnpm jobs:sites <folder>
// They're picked from what pages told search engines in a crawl of the web (`web-data.ts`). The names
// of its files that have been read are kept with the sites, so once they all are there's nothing more
// to ask for. To them are added those that `pnpm jobs:crawl-careers` has found so far in newer crawls,
// from the folder's `crawled/`, and the websites of the employers with jobs on a job system
// (`on-systems.ts`), which may have more of them. Then the sites that the newest web graph (`web-graph.ts`)
// has on the job systems that are read as any other site is. No site is asked for anything here.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { postingAt } from '../../src/boards/posting';
import { isAgencyName } from './agency';
import { writeWhole } from './kept-files';
import { domainFor } from './logo-places';
import { websitesOnSystems } from './on-systems';
import { isUndisclosed } from './undisclosed';
import { PARTS, sitesIn, type Seen } from './web-data';
import { graphs, hostsIn } from './web-graph';

/**
 * Job systems with no reader of their own, as an employer's site there can be read as any other is:
 * with its jobs in a sitemap, or by its links. Their terms, read in December 2026, don't keep programs
 * out.
 */
export const READ_AS_ANY: readonly string[] = [
  'bizneo.cloud',
  'catsone.com',
  'checkwritersrecruit.com',
  'dvinci-hr.com',
  'eploy.net',
  'flair.hr',
  'hiringthing.com',
  'jobtoolz.com',
  'onlyfy.jobs',
  'talent-soft.com',
  'talexio.com',
  'varbi.com',
];

const Sites = z.object({
  /** The files that have been read, and which web graph was for which job system. */
  read: z.array(z.string()),
  /** The sites, by their hosts, each with how most of its jobs' pages were written (`shapeOf`). */
  sites: z.record(z.string(), z.array(z.string())),
});
export type Sites = z.infer<typeof Sites>;
/**
 * As a version before had them: only the sites with a software job, so the files are to be read again
 * for the others.
 */
const Older = z.object({ hosts: z.array(z.string()) }).transform(({ hosts }): Sites => ({
  read: [],
  sites: Object.fromEntries(hosts.map((host) => [host, []])),
}));

const at = (folder: string) => join(folder, 'sites.json');
/** What a folder has of them: nothing yet where it has no file. */
export const readSites = (folder: string): Sites =>
  existsSync(at(folder))
    ? z.union([Sites, Older]).parse(JSON.parse(readFileSync(at(folder), 'utf8')))
    : { read: [], sites: {} };

/** First words that many companies' names share, in the languages boards were seen to have them in. */
const COMMON =
  /^(?:an|client|confidential|công|empresa|for|hire|hiring|https?|job|our|state|the|university|บริษัท|.)$/u;
/**
 * What a company goes by, near enough: the first word of its name, or all of it where that's a common
 * one. An employer's own companies share it: "Kelpline GmbH" and "Kelpline Ports (France) SAS".
 */
export function goesBy(company: string): string {
  const [first = company] = company.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  return COMMON.test(first) ? company : first;
}

/** How many names one employer's jobs are under at most, as parts of it have names of their own. */
const FEW = 3;
/** The share of a site's jobs that are under one name where it has more: the site is still its own. */
const MOST = 0.8;

/**
 * How many jobs without a company's name make a site an agency's or a job board's, whatever the rest
 * are under: it's often its own name. An employer's site can have a few such by mistake.
 */
const ENOUGH_UNDISCLOSED = 10;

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
  const undisclosed = inAll([...companies].filter(([name]) => isUndisclosed(name)));
  if (undisclosed >= ENOUGH_UNDISCLOSED) return false;
  const names = [...Map.groupBy(companies, ([company]) => goesBy(company)).values()].map(inAll);
  return names.length <= FEW || Math.max(...names) > jobs * MOST;
}

/** A host without the "www." that many answer with and without. */
export const bare = (host: string): string => host.replace(/^www\./, '');

/** Whether a page is on a hiring board there's a reader for. */
export const isOnBoard = (address: string): boolean =>
  postingAt(address.replace(/^http:/, 'https:')) !== undefined;

/** How many ways of writing its jobs' pages are kept of a site. */
const MOST_KEPT = 3;
/** The ways most of a site's jobs' pages were written, less any that's one page's own: "cook". */
const mostWritten = ({ shapes }: Seen): string[] =>
  [...shapes]
    .filter(([shape]) => shape.includes('*'))
    .toSorted(([, a], [, b]) => b - a)
    .slice(0, MOST_KEPT)
    .map(([shape]) => shape);

/**
 * The careers sites among those a crawl saw, by their hosts, each with how its jobs' pages were
 * written: one employer's, and not on a hiring board there's a reader for. One seen with "www." and
 * without is the one that had more jobs.
 */
export function careersAmong(seen: readonly Seen[]): Sites['sites'] {
  const theirs = seen.filter((site) => isOneEmployers(site) && !isOnBoard(site.page));
  return Object.fromEntries(
    [...Map.groupBy(theirs, ({ host }) => bare(host)).values()].flatMap((twins) =>
      twins
        .toSorted((a, b) => b.jobs - a.jobs)
        .slice(0, 1)
        .map((site) => [site.host, mostWritten(site)] as const),
    ),
  );
}

/**
 * Sites known by their hosts alone, and not by how their jobs' pages are written. One seen with "www."
 * and without is there once.
 */
function byHost(hosts: readonly string[]): Sites['sites'] {
  const once = new Map(hosts.map((host) => [bare(host), host])).values();
  return Object.fromEntries([...once].map((host) => [host, []]));
}

/** The careers sites found in newer crawls, by the crawls' names, the newest last. */
function crawledIn(folder: string): [from: string, sites: Sites['sites']][] {
  const from = join(folder, 'crawled');
  const files = existsSync(from) ? readdirSync(from).toSorted() : [];
  // Beside them are the links in their pages, for `find.ts`.
  return files
    .filter((file) => file.endsWith('.json'))
    .map((file) => [
      file.replace(/\.json$/, ''),
      Sites.shape.sites.parse(JSON.parse(readFileSync(join(from, file), 'utf8'))),
    ]);
}

/** The websites of a folder's employers that have jobs on a job system: any that can be their own. */
const websitesIn = (folder: string): Sites['sites'] =>
  byHost(
    websitesOnSystems(folder)
      .filter(([address, company]) => domainFor(address, company) !== undefined)
      .map(([address]) => new URL(address).host),
  );

/** What a folder has read, and what adds the sites found in something to its `sites.json`. */
function opened(folder: string, say: (line: string) => void) {
  const { read, sites } = readSites(folder);
  const add = (name: string, found: Sites['sites']) => {
    // One that's known by its other name, with "www." or without, goes on as it's kept.
    const known = new Map(Object.keys(sites).map((host) => [bare(host), host]));
    for (const [seen, shapes] of Object.entries(found)) {
      const host = known.get(bare(seen)) ?? seen;
      sites[host] = [...new Set([...shapes, ...(sites[host] ?? [])])];
    }
    // After each, so one that fails loses nothing of those before it.
    writeWhole(at(folder), { read, sites } satisfies Sites);
    const [many, all] = [found, sites].map((some) => String(Object.keys(some).length));
    say(`${name}: ${many} careers sites, ${all} in all`);
  };
  return { read, add };
}

/**
 * Adds the sites in newer crawls, those of employers on job systems, and those in the files a folder
 * hasn't read yet to its `sites.json`, and says how many each had.
 */
export async function findSites(
  folder: string,
  say: (line: string) => void,
  send: typeof fetch = fetch,
): Promise<void> {
  const { read, add } = opened(folder, say);
  add('Employers on job systems', websitesIn(folder));
  // Each time, as a crawl's pages are opened over days and there can be more of its sites now.
  for (const [crawl, found] of crawledIn(folder)) add(crawl, found);
  // One after another: asked for several at once, their server refuses.
  for (const part of PARTS.filter((one) => !read.includes(one))) {
    const found = careersAmong(await sitesIn(part, send));
    read.push(part);
    add(part, found);
  }
}

/**
 * Adds the sites that the newest web graph has on those job systems. Each graph is read once for
 * each: a crawl opens only some of a system's sites, but some page links to nearly all of them.
 */
export async function findLinked(
  folder: string,
  say: (line: string) => void,
  send: typeof fetch = fetch,
  systems = READ_AS_ANY,
): Promise<void> {
  const [graph = ''] = await graphs(send);
  const { read, add } = opened(folder, say);
  const nameOf = (domain: string) => `${graph}, ${domain}`;
  const unread = systems.filter((domain) => !read.includes(nameOf(domain)));
  if (unread.length === 0) return;
  const starts = unread.map((domain) => `${domain.split('.').reverse().join('.')}.`);
  const hosts = await hostsIn(graph, send, starts);
  read.push(...unread.map(nameOf));
  // An employer's has no "www.": the system's certificate doesn't cover one that does.
  add(graph, byHost(hosts.map(bare)));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder] = process.argv.slice(2);
  if (folder === undefined) {
    console.error('Which folder? It gets sites.json.');
    process.exit(2);
  }
  const say = (line: string) => {
    console.log(line);
  };
  await findSites(folder, say);
  await findLinked(folder, say);
}
