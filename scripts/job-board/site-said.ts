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

/**
 * A website's host in a line, and one in an address to write to: "jobs@northwind.example". Not what's
 * before the "@" there, nor a part of a page's address: "social.example/northwind.freight". Nor the
 * name of someone's page on a social network: "@northwind.freight".
 */
const HOST =
  /(?<![a-z0-9.-]|(?<!\/)\/|(?<!\w)@)(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}(?![a-z0-9@-]|\.[a-z0-9])/gi;
/** What looks like one and isn't: the end of a sentence with no space after it, and "Tide.js". */
const NO_HOST = /[a-z0-9]\.[A-Z][a-z]+$|\.[jJ][sS]$/;

/** The websites a posting names by its employer's name: the hosts of each, by its domain. */
function sitesIn(parts: readonly PostingPart[], company: string): ReadonlyMap<string, string[]> {
  const said = parts.flatMap(({ lines, links = [] }) => [
    ...links,
    ...lines
      .flatMap((line) => line.match(HOST) ?? [])
      .filter((host) => !NO_HOST.test(host))
      .map((host) => `https://${host}`),
  ]);
  const hosts = new Map<string, string[]>();
  for (const address of said) {
    const domain = domainFor(address, company);
    if (domain === undefined || !isNamedFor(domainOf(domain)?.name ?? '', company)) continue;
    hosts.set(domain, [...(hosts.get(domain) ?? []), new URL(address).hostname]);
  }
  return hosts;
}

/** The website by an employer's name that the most of its postings name, if any does. */
export function siteSaidIn(
  postings: readonly (readonly PostingPart[])[],
  company: string,
): string | undefined {
  const all = postings.flatMap((parts) => [...sitesIn(parts, company)]);
  const times = [...Map.groupBy(all, ([domain]) => domain)];
  const [most] = times.toSorted(([, one], [, other]) => other.length - one.length);
  if (most === undefined) return undefined;
  const [domain, hosts] = most;
  // Some answer only there. One for its jobs, as "jobs.northwind.example" is, is no website.
  const www = `www.${domain}`;
  return `https://${hosts.some(([, its]) => its.includes(www)) ? www : domain}/`;
}
