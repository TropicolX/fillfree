import type { PostingPart } from '../boards/description';
import { plain } from '../engine/fit';

/*
 * A company's own site, as its job posting links to it, and the pages of it fillfree would read
 * for more hooks, at the person's press.
 * It's never guessed from the company's name: acme.com may be
 * someone else's, and reading it would put a stranger's words on the card.
 */

/** A company's own site, and the pages of it to read. */
export interface Site {
  /** Its domain, as the card names it: "practicestudio.com". */
  domain: string;
  /** The pages to read, its home page first: `MOST_PAGES` at most. */
  pages: readonly string[];
}

/** The most pages read of a site, its home page among them. */
export const MOST_PAGES = 4;

/**
 * Words a company's domain may add to its name, either way round: "practicestudiohq". With
 * "careers" and "jobs", the rule finds 219 of the 287 postings measured.
 */
const ADDED = ['hq', 'app', 'labs', 'inc', 'team', 'get', 'try', 'use', 'join', 'careers', 'jobs'];
/** A domain's second part where its ending has two, as ".co.uk", ".com.au" and ".or.jp" have. */
const SECOND = new Set('ac co com edu gob go gov govt ltd ne net or org plc'.split(' '));
/** And those that only one country has, as another's may be a company: a town's, a school's. */
const SECOND_IN: ReadonlyMap<string, ReadonlySet<string>> = new Map(
  Object.entries({
    ae: 'sch',
    at: 'gv',
    au: 'asn',
    br: 'adv blog ind med tec tur',
    ca: 'ab bc gc mb nb nl ns nt nu on pe qc sk yk',
    fr: 'asso gouv tm',
    id: 'biz my sch web',
    in: 'bank ind nic res',
    jp: 'ad ed gr lg',
    ke: 'sc',
    kr: 're',
    no: 'kommune',
    nz: 'health iwi school',
    pl: 'bialystok biz gda info krakow lodz poznan rzeszow waw',
    ru: 'spb',
    sa: 'med',
    th: 'in',
    tr: 'av bel',
    uk: 'nhs police sch',
  }).map(([country, all]) => [country, new Set(all.split(' '))]),
);
/** A part of a page's address that names a legal page: privacy, terms, policies, cookies. */
const LEGAL =
  /(?:^|[-_])(?:privacy|terms|polic(?:y|ies)|legal|cookies?|gdpr|imprint|impressum)(?:[-_.]|$)/;
/** A part of a page's address that names a list of jobs, or a job on it. */
const JOBS = /^(?:careers?|jobs?|openings|positions|vacancies|open-(?:roles|positions)|join-us)$/;
/** The first part of a host that holds a company's jobs: "careers.practicestudio.com". */
const JOBS_HOST = /^(?:careers?|jobs?|apply|boards?|hiring|talent|recruiting)$/;
/** The last part of a page's address, where it's a page: no ending, or a page's. */
const PAGE = /^[^.]*$|\.(?:html?|php|aspx?)$/;

/** A name in letters and digits alone, as a domain spells it: "practicestudio". */
export const spelled = (name: string) => plain(name).replace(/[^a-z0-9]/g, '');

/**
 * A host's domain, and its name: the part before its ending, whatever the ending (".com", ".io",
 * or two parts, as ".co.uk"). Nothing for an address by number, or a host with no ending.
 */
export function domainOf(host: string): { name: string; domain: string } | undefined {
  const parts = host.toLowerCase().replace(/\.$/, '').split('.');
  const last = parts.at(-1) ?? '';
  if (/^\d*$/.test(last)) return undefined;
  // Nobody is called "www": "www.ne.se" is the site of "ne.se".
  const before = parts.at(-3) ?? 'www';
  const second = parts.at(-2) ?? '';
  const isSecond =
    (/^[a-z]{2}$/.test(last) && SECOND.has(second)) || SECOND_IN.get(last)?.has(second) === true;
  const twoPart = before !== 'www' && isSecond;
  // A school's is under its area's: "harbourhigh.kent.sch.uk".
  const isByArea = last === 'uk' && second === 'sch' && (parts.at(-4) ?? 'www') !== 'www';
  const at = parts.length - (isByArea ? 4 : twoPart ? 3 : 2);
  const name = parts[at];
  return name === undefined ? undefined : { name, domain: parts.slice(at).join('.') };
}

/** Whether a domain's name is the company's, alone or with a short word added either way. */
export const named = (domainName: string, company: string) => {
  const name = spelled(domainName);
  return (
    name === company || ADDED.some((word) => name === company + word || name === word + company)
  );
};

/** What's said most often, the first said where two are said as often. */
function most(said: readonly string[]): string | undefined {
  const times = new Map<string, number>();
  for (const each of said) times.set(each, (times.get(each) ?? 0) + 1);
  let found: string | undefined;
  for (const [each, count] of times) {
    if (found === undefined || count > (times.get(found) ?? 0)) found = each;
  }
  return found;
}

/** A page's address as it's read: over `https`, without its place on the page or campaign tags. */
function pageAt(link: URL): URL {
  const page = new URL(link);
  page.protocol = 'https:';
  page.hash = '';
  for (const key of [...page.searchParams.keys()]) {
    if (key.startsWith('utm_')) page.searchParams.delete(key);
  }
  return page;
}

/** Whether a page is one to read: not a legal page, a list of jobs or a file. */
function readable(page: URL, domain: string): boolean {
  const parts = page.pathname.toLowerCase().split('/').filter(Boolean);
  const first = page.hostname.split('.')[0] ?? '';
  return (
    PAGE.test(parts.at(-1) ?? '') &&
    !parts.some((part) => LEGAL.test(part) || JOBS.test(part)) &&
    !(page.hostname !== domain && JOBS_HOST.test(first))
  );
}

/** One address a page, with or without "www." and whatever slash it ends with. */
const sameAs = (page: URL) =>
  `${page.hostname.replace(/^www\./, '')}${page.pathname.replace(/\/+$/, '')}${page.search}`;

/**
 * The company's own site, where its posting links to one: a domain whose name is the company's,
 * as its board names it (`named`), the one linked most. The pages to read are the home page of
 * its host linked most, other than a host of jobs, and then the pages the posting links to on
 * it, but no legal page, list of jobs or file: `MOST_PAGES` at most. Nothing where the posting
 * links to no such site.
 */
export function siteOf(parts: readonly PostingPart[], company: string): Site | undefined {
  const name = spelled(company);
  if (name === '') return undefined;
  const theirs = parts
    .flatMap(({ links }) => links ?? [])
    .flatMap((link) => {
      if (!URL.canParse(link)) return [];
      const page = pageAt(new URL(link));
      const found = domainOf(page.hostname);
      return found !== undefined && named(found.name, name) ? [{ page, domain: found.domain }] : [];
    });
  const domain = most(theirs.map((each) => each.domain));
  if (domain === undefined) return undefined;
  const onSite = theirs.flatMap((each) => (each.domain === domain ? [each.page] : []));
  const homes = onSite.map(({ hostname }) => new URL(`https://${hostname}/`));
  const host = most(homes.flatMap((home) => (readable(home, domain) ? [home.hostname] : [])));
  const pages: URL[] = [];
  for (const page of [new URL(`https://${host ?? domain}/`), ...onSite]) {
    if (readable(page, domain) && !pages.some((each) => sameAs(each) === sameAs(page))) {
      pages.push(page);
    }
  }
  return { domain, pages: pages.slice(0, MOST_PAGES).map(String) };
}
