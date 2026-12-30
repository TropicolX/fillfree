import type { Ask } from './ask';
import { whoseAre, type Seen } from './crawl';
import { readSitemap } from './sitemap';
import { SYSTEMS } from './systems';

/*
 * The employers a job system names itself, in the list of its pages that it keeps for search
 * engines. The crawls and the web graphs (`crawl.ts`, `web-graph.ts`) see only some of those.
 */

/** The systems that have such a list, by their domains. */
export const LISTS_ITS_OWN: readonly string[] = SYSTEMS.flatMap(({ domain, itsSites }) =>
  itsSites === undefined ? [] : [domain],
);

/** The addresses in a file of a list. One that isn't there fails, as an empty list would be wrong. */
async function readFile(address: string, ask: Ask) {
  const answer = await ask(address, 'file');
  const read = answer.kind === 'answered' ? readSitemap(String(answer.data)) : undefined;
  if (read === undefined) throw new Error(`No list at ${address}`);
  return read;
}

/**
 * The employers' sites that a system's own list has, each once. A long list is in files, with the
 * employers first and then all their jobs, so it's read up to the first file that names nobody.
 */
export async function employersListed(domain: string, ask: Ask): Promise<Seen> {
  const its = SYSTEMS.find((system) => system.domain === domain)?.itsSites;
  const { add, seen } = whoseAre();
  if (its === undefined) return seen();
  const list = await readFile(its.at, ask);
  const files = list.kind === 'index' ? list.files : [its.at];
  for (const file of files) {
    const read = file === its.at ? list : await readFile(file, ask);
    const sites = read.kind === 'pages' ? read.pages.flatMap((page) => its.siteIn(page) ?? []) : [];
    if (sites.length === 0) break;
    for (const site of sites) add(`https://${site}/`);
  }
  return seen();
}
