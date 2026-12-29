import type { PostingPart } from '../../src/boards/description';
import { domainOf } from '../../src/research/site';
import { domainFor } from './logo-places';
import { isNamedFor } from './logo-whose';

/*
 * The website an employer's own postings name. Many boards have no logo and no link to a website,
 * and the website has a logo.
 */

/** How many of an employer's postings are looked through: past those, they say the same again. */
export const LOOKED_THROUGH = 20;

/** A website's host in a line, and one in an address there: "jobs@northwind.example". */
const HOST = /(?<![a-z0-9.-])(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}/gi;

/** The websites a posting names by its employer's name, each once. */
function sitesIn(parts: readonly PostingPart[], company: string): ReadonlySet<string> {
  const said = parts.flatMap(({ lines, links = [] }) => [
    ...links,
    ...lines.flatMap((line) => line.match(HOST)?.map((host) => `https://${host}`) ?? []),
  ]);
  return new Set(
    said.flatMap((address) => {
      const domain = domainFor(address, company);
      if (domain === undefined || !isNamedFor(domainOf(domain)?.name ?? '', company)) return [];
      // Some answer only there. One for its jobs, as "jobs.northwind.example" is, is no website.
      const { hostname } = new URL(address);
      return [`https://${hostname === `www.${domain}` ? hostname : domain}/`];
    }),
  );
}

/** The website by an employer's name that the most of its postings name, if any does. */
export function siteSaidIn(
  postings: readonly (readonly PostingPart[])[],
  company: string,
): string | undefined {
  const all = postings.flatMap((parts) => [...sitesIn(parts, company)]);
  const times = Map.groupBy(all, (site) => site);
  return [...times].toSorted(([, one], [, other]) => other.length - one.length)[0]?.[0];
}
