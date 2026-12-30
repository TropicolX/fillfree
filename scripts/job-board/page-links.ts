import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { Employer } from '../../src/feed/employer-board';
import type { Seen } from './crawl';
import { writeWhole } from './kept-files';

/*
 * The employers that the pages opened in a crawl link to (`crawl-careers.ts`), and those that careers
 * sites do as they're read (`careers.ts`), for `pnpm jobs:find` to add to those there are: kept in a
 * folder's `links/`, by the crawl's name or what else they were found in.
 */

const Links = z.object({
  employers: z.array(Employer.omit({ company: true })),
  sites: z.array(z.string()),
}) satisfies z.ZodType<Seen>;

const at = (folder: string, crawl: string) => join(folder, 'links', `${crawl}.json`);

/** The employers a crawl's pages have linked to so far. */
export const readLinks = (folder: string, crawl: string): Seen =>
  existsSync(at(folder, crawl))
    ? Links.parse(JSON.parse(readFileSync(at(folder, crawl), 'utf8')))
    : { employers: [], sites: [] };

export function writeLinks(folder: string, crawl: string, links: Seen): void {
  mkdirSync(join(folder, 'links'), { recursive: true });
  writeWhole(at(folder, crawl), links);
}

/** Every crawl whose pages' links a folder has, by its name, oldest first. */
export function linksIn(folder: string): [crawl: string, links: Seen][] {
  const from = join(folder, 'links');
  const crawls = existsSync(from) ? readdirSync(from).toSorted() : [];
  return crawls
    .map((file) => file.replace(/\.json$/, ''))
    .map((crawl) => [crawl, readLinks(folder, crawl)]);
}
