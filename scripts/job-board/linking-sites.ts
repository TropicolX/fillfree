// Finds the employers that the sites linking to a board (`graph-links.ts`) link to, for `pnpm jobs:find`
// to add to the ones there are.
//
// Run: pnpm jobs:linking-sites <folder> <graph>
// The sites are in the folder's `linking.json`. Each one's front page is opened, and the pages it links
// to for its jobs, until one of them links to somebody, and only what its robots.txt lets a program.
// Who's found is in the folder's `links/` (`page-links.ts`), by the graph's name.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { addressesOn, jobsPagesOn } from '../../src/boards/on-page';
import { boardAsker, type Ask } from './ask';
import { keepsOut } from './careers';
import { domainOf } from './careers-shares';
import { whoseAre } from './crawl';
import { writeLinks } from './page-links';
import { LONGEST_GAP, ONCE, RulesOfWebsites } from './website-rules';

/** How long a run goes on asking. */
const LONGEST = 3 * 60 * 60 * 1000;
/** How many sites are read at once, each by itself. */
const AT_ONCE = 128;
/** How many links deep from its front page a site is read, and how many of its pages at each. */
const DEEP = 2;
const MOST = 3;
/** How many times one address can lead to another before it's left. */
const MOST_HOPS = 5;

/**
 * A page of a site, and where it was in the end: nothing where it can't be read, or mayn't be. Each
 * address it leads to is asked for by the rules of its own website, and one that's somebody's on a
 * board (`isSomebodys`) says enough without its page.
 */
async function pageAt(
  address: string,
  rules: RulesOfWebsites,
  ask: Ask,
  isSomebodys: (address: string) => boolean,
) {
  let next = address;
  for (let hops = 0; hops <= MOST_HOPS; hops += 1) {
    const { origin } = new URL(next);
    const its = await rules.of(origin);
    if (its === undefined || its.gap > LONGEST_GAP) return undefined;
    const at = next.replace(origin, its.there);
    if (keepsOut(new URL(at).hostname) || !its.mayAsk(at)) return undefined;
    if (its.gap > 0) await sleep(its.gap);
    const page = await ask(at, 'lead', ONCE);
    if (page.kind !== 'answered') return undefined;
    if (page.from === undefined) return { markup: String(page.data), from: at };
    if (isSomebodys(page.from)) return { markup: '', from: page.from };
    next = page.from;
  }
  return undefined;
}

/**
 * Goes through a site's pages from its front page on, until one has somebody's address on a board
 * (`add`). Says whether any could be read, and whether one had.
 */
async function readSite(host: string, ask: Ask, add: (address: string) => boolean) {
  const rules = new RulesOfWebsites(ask);
  const been = new Set<string>();
  let isRead = false;
  let turn = [`https://${host}/`];
  for (let depth = 0; depth <= DEEP; depth += 1) {
    const next: string[] = [];
    for (const address of turn) {
      been.add(address);
      const page = await pageAt(address, rules, ask, add);
      if (page === undefined) continue;
      isRead = true;
      // One that leads straight to its board has the address of that.
      const isSomebodys = [page.from, ...addressesOn(page.markup)].map(add);
      if (isSomebodys.includes(true)) return { isRead, isLinking: true };
      const domain = domainOf(new URL(page.from).hostname);
      next.push(...jobsPagesOn(page.markup, page.from, (other) => domainOf(other) === domain));
    }
    turn = [...new Set(next)].filter((address) => !been.has(address)).slice(0, MOST);
  }
  return { isRead, isLinking: false };
}

/** Reads a folder's sites, and says how it went. */
export async function readLinking(folder: string, graph: string, ask: Ask): Promise<string> {
  const sites = JSON.parse(readFileSync(join(folder, 'linking.json'), 'utf8')) as string[];
  const { add, seen } = whoseAre();
  let [read, link] = [0, 0];
  const broken: string[] = [];
  const waiting = [...sites];
  const work = async () => {
    for (let host = waiting.shift(); host !== undefined; host = waiting.shift()) {
      // What a page says can be anything, and one that can't be read mustn't stop the others.
      const site = await readSite(host, ask, add).catch((error: unknown) => {
        broken.push(String(error));
      });
      if (site?.isRead === true) read += 1;
      if (site?.isLinking === true) link += 1;
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  const links = seen();
  writeLinks(folder, graph, links);
  return [
    `${graph}: ${String(read)} of the ${String(sites.length)} sites could be read, and ` +
      `${String(link)} link to somebody: ${String(links.employers.length)} employers with a ` +
      `board, and ${String(links.sites.length)} on job systems`,
    ...broken.map((why) => `  ${why}`),
  ].join('\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder, graph] = process.argv.slice(2);
  if (folder === undefined || graph === undefined) {
    console.error('Which folder, and which graph? "linking cc-main-2027-jan-feb-mar"');
    process.exit(2);
  }
  console.log(await readLinking(folder, graph, boardAsker(fetch, undefined, Date.now() + LONGEST)));
}
