// Puts together what a few machines read of employers' own careers sites (`careers.ts`), each of
// which reads a share of them and writes it to a folder of its own beside `careers/`.
//
// Run: pnpm jobs:careers-together <folder>
import { readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packOf } from '../../src/job-board/word-index';
import { whoseAre } from './crawl';
import { readEntries, writeEntries } from './kept-files';
import { readLinks, writeLinks } from './page-links';

/** Which of the sites one machine reads, of all that share them: the second of four, say. */
export interface Share {
  at: number;
  of: number;
}

/** A share as it's written: "2-of-4". Nothing for any other words. */
export function shareNamed(words: string): Share | undefined {
  const [, at, of] = /^([1-9]\d?)-of-([1-9]\d?)$/.exec(words) ?? [];
  const share = { at: Number(at), of: Number(of) };
  return share.at <= share.of ? share : undefined;
}

/** Where the sites of a folder are kept: all of them, or one share. */
export const careersAt = (folder: string, share?: Share) =>
  join(
    folder,
    share === undefined ? 'careers' : `careers-${String(share.at)}-of-${String(share.of)}`,
  );

/** What the employers that the sites link to are kept by there (`page-links.ts`), for `find.ts`. */
export const ON_SITES = 'careers sites';

/** The domain a host is on: "careers.northwind.co.uk" is on "northwind.co.uk". */
export function domainOf(host: string): string {
  const names = host.split('.');
  const [second = '', first = ''] = names.slice(-2);
  return names.slice(first.length === 2 && second.length <= 3 ? -3 : -2).join('.');
}

/** Whether a site is in a share. Those on one domain all are, as they're likely on one system. */
export const isIn = ({ at, of }: Share, host: string) => packOf(domainOf(host), of) === at - 1;

/**
 * Has a folder's `careers/` hold what each share has now. Those of a share that never came, as where
 * a machine was lost, stay as they were. Says what came.
 */
export function putTogether(folder: string): string {
  const came = readdirSync(folder).flatMap(
    (name) => shareNamed(name.replace(/^careers-/, '')) ?? [],
  );
  const sites = readEntries(careersAt(folder));
  const before = sites.size;
  for (const share of came) {
    for (const [host, site] of readEntries(careersAt(folder, share))) sites.set(host, site);
  }
  writeEntries(careersAt(folder), sites);
  const linked = [undefined, ...came].map((share) => readLinks(careersAt(folder, share), ON_SITES));
  writeLinks(careersAt(folder), ON_SITES, whoseAre(...linked).seen());
  for (const share of came) rmSync(careersAt(folder, share), { recursive: true });
  return `${String(sites.size)} careers sites, ${String(before)} before the ${String(came.length)} shares`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder] = process.argv.slice(2);
  if (folder === undefined) {
    console.error('Which folder? It holds what each machine read.');
    process.exit(2);
  }
  console.log(putTogether(folder));
}
