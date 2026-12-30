// Adds the employers that new crawls of the web saw, and those that its pages lead to, to a folder's
// `employers.json` (`known.ts`), and the careers sites on job systems to its `on-systems.json`
// (`systems.ts`).
//
// Run: pnpm jobs:find <folder>
// What's read is kept in `crawls.json` beside it, crawls (`crawl.ts`) and web graphs (`web-graph.ts`),
// each with the boards' hosts it was read for: the next time only newer ones are, and the others only
// for a board that's new here. So are the links that `pnpm jobs:crawl-careers` found in a crawl's pages
// (`page-links.ts`), in the folder's `crawled/`, and those that `pnpm jobs:careers` found on careers
// sites, in its `careers/`, each with the employers taken up from it. A list that a job system keeps of
// its own employers (`own-lists.ts`) is read once a month. An employer isn't asked for here: `pnpm
// jobs:collect` does that, and takes out the ones that are gone.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { boardAsker } from './ask';
import { careersAt } from './careers-shares';
import { keyOf } from './collect';
import { crawls, employersIn, HOSTS, type Seen } from './crawl';
import { writeWhole } from './kept-files';
import { readOnSystems, readKnown, writeOnSystems, writeKnown } from './known';
import { employersListed, LISTS_ITS_OWN } from './own-lists';
import { linksIn } from './page-links';
import { employersLinked, graphs } from './web-graph';

/**
 * How many crawls to read, from the newest: two years of them. Each sees only some of the
 * employers, and those since the end of 2025 hardly any of Lever's.
 */
const NEWEST = 24;
/** And how many web graphs: a year of them, as most hosts only an older one has are gone. */
const NEWEST_GRAPHS = 12;

/** What crawls and web graphs go by, among all that `crawls.json` has. */
const A_CRAWL = /^CC-MAIN-\d{4}-\d{2}$/;
const A_GRAPH = /^cc-main-\d{4}-/;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** The month a graph ends in, counted on from year to year. */
const endOf = (graph: string) =>
  (Number(/\d+(?=-[a-z])/.exec(graph)?.[0]) % 100) * 12 + MONTHS.indexOf(graph.slice(-3));

/** The newest first: crawls by the week in their names, and graphs by the month they end in. */
const byName = (one: string, other: string) => (one < other ? 1 : -1);
const byEnd = (one: string, other: string) => endOf(other) - endOf(one);

/** The hosts of the four boards there were when `crawls.json` named only its crawls. */
const FIRST = [
  'co,lever,eu,jobs)/',
  'co,lever,jobs)/',
  'com,ashbyhq,jobs)/',
  'com,workable,apply)/',
  'io,greenhouse,boards)/',
  'io,greenhouse,eu,boards)/',
  'io,greenhouse,eu,job-boards)/',
  'io,greenhouse,job-boards)/',
];
/** The hosts each crawl and graph has been read for, or the employers it's been read for by its links. */
const Read = z.union([
  z.record(z.string(), z.array(z.string())),
  z.array(z.string()).transform((all) => Object.fromEntries(all.map((crawl) => [crawl, FIRST]))),
]);

/**
 * Adds the employers in the crawls and the web graphs a folder hasn't read, and says how many each
 * had. One read for some of the hosts is read only for the others: the employers taken out since, as
 * their boards are gone, would all come back.
 */
export async function find(
  folder: string,
  say: (line: string) => void,
  send: typeof fetch = fetch,
  hosts = HOSTS,
  now = Date.now(),
): Promise<void> {
  const at = join(folder, 'crawls.json');
  const read = existsSync(at) ? Read.parse(JSON.parse(readFileSync(at, 'utf8'))) : {};
  const known = readKnown(folder) ?? [];
  const keys = new Set(known.map(keyOf));
  const sites = new Set(readOnSystems(folder));
  const add = async (
    name: string,
    from: (unread: readonly string[]) => Promise<Seen> | Seen,
    of: readonly string[],
  ) => {
    const before = new Set(read[name]);
    const unread = of.filter((one) => !before.has(one));
    if (unread.length === 0) return;
    const seen = await from(unread);
    const fresh = seen.employers.filter((one) => !keys.has(keyOf(one)));
    known.push(...fresh);
    fresh.forEach((one) => keys.add(keyOf(one)));
    const had = sites.size;
    seen.sites.forEach((site) => sites.add(site));
    read[name] = [...before, ...unread];
    // After each, so one that fails loses nothing of those before it.
    writeKnown(folder, known);
    writeOnSystems(folder, [...sites]);
    writeWhole(at, read);
    say(
      `${name}: ${String(fresh.length)} new, ${String(known.length)} in all; on job systems, ` +
        `${String(sites.size - had)} and ${String(sites.size)}`,
    );
  };
  // They're here already, so they're there on a day the crawls can't be read too.
  const linked = [join(folder, 'crawled'), careersAt(folder)].flatMap(linksIn);
  for (const [from, links] of linked) {
    const those = (unread: readonly string[]): Seen => {
      const isNew = new Set(unread);
      return { ...links, employers: links.employers.filter((one) => isNew.has(keyOf(one))) };
    };
    await add(`links in ${from}`, those, [...links.employers.map(keyOf), ...links.sites]);
  }
  /**
   * The ones there are, by their list. It's on a server of its own, and while that doesn't answer,
   * those it had the last time are read for the boards that are new since.
   */
  const namesOf = (
    list: typeof crawls,
    is: RegExp,
    newestFirst: (one: string, other: string) => number,
  ) =>
    list(send).catch((error: unknown) => {
      const before = Object.keys(read).filter((name) => is.test(name));
      if (before.length === 0) throw error;
      say(`${String(error)}, so it goes by the ${String(before.length)} it had`);
      return before.toSorted(newestFirst);
    });
  for (const crawl of (await namesOf(crawls, A_CRAWL, byName)).slice(0, NEWEST)) {
    await add(crawl, (unread) => employersIn(crawl, send, unread), hosts);
  }
  // A graph has no pages, only hosts, which say who's there where each employer has its own.
  const own = hosts.filter((host) => host.endsWith(','));
  for (const graph of (await namesOf(graphs, A_GRAPH, byEnd)).slice(0, NEWEST_GRAPHS)) {
    await add(graph, (unread) => employersLinked(graph, send, unread), own);
  }
  const ask = boardAsker(send);
  const month = new Date(now).toISOString().slice(0, 7);
  // One that can't be read says nothing of the others, so they're read before the run fails for it.
  const failed: string[] = [];
  for (const domain of LISTS_ITS_OWN) {
    const host = `${domain.split('.').reverse().join(',')},`;
    const those = own.includes(host) ? [host] : [];
    await add(`${domain}’s own list, ${month}`, () => employersListed(domain, ask), those).catch(
      (error: unknown) => failed.push(String(error)),
    );
  }
  if (failed.length > 0) throw new Error(failed.join('\n'));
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
