import type { Markup } from '../../src/boards/description';
import { everyCode, type Listed } from '../../src/boards/listed';
import { COUNTRY_CODES } from '../../src/bank/standing';
import { plainWords } from '../../src/feed/plain-words';
import type { Region } from '../../src/job-board/job';
import { namesState } from '../../src/bank/states';
import { postingIn, remoteFrom } from '../../src/page/posting/posting-data';
import { titleOf } from './company';
import { heldBy, thingsOn, type Thing } from './microdata';
import { countryNamed, openTo } from './open-to';
import { placeInAddress } from './place-in-address';

/*
 * The job on a page of an employer's own site, from the page's own data: what search engines read a
 * job by, in the page's `ld+json` scripts (`posting-data.ts`), or else in the marks on its tags
 * (`microdata.ts`). Nothing else on it is read.
 */

export interface JobPage {
  listed: Omit<Listed, 'job'>;
  /** The parts of the world it's open to, beside its countries, where it names them all. */
  regions?: Region[];
  /** Whose it is, as the page says it; none as `''`. */
  company: string;
  /** Where that company's logo is, as an address, where it says. */
  logo?: string;
  /** When it closes, where it says. */
  until?: number;
}

/**
 * Each script on a page: its tag's attributes, and what it holds, to the page's end where it's never
 * closed. Its tag is looked at apart, so that a broken page takes no longer than another.
 */
const SCRIPT = /<script\b([^<>]*)>([\s\S]*?)(?:<\/script\b|$)/gi;
const IS_DATA = /\btype\s*=\s*["']?application\/ld(?:\+|&#x2b;|&#43;)json\b/i;
export const dataOn = (page: string): string[] =>
  [...page.matchAll(SCRIPT)].flatMap(([, tag = '', held = '']) => (IS_DATA.test(tag) ? held : []));

/**
 * A name that says nothing of whose job it is: only marks, a system's own code for a company
 * ("KLPKLPUS"), or something with a date ("Posting Date: 04/01/2027").
 */
const SAYS_NOTHING = /^(?:[^\p{L}\p{N}]+|([A-Z]{3,4})\1[A-Z]{2}|.*\d\/ ?\d{1,2}\/ ?\d{4}.*)$/u;
/** What a page says of itself for whoever shares it, by its name for that: `''` where it doesn't. */
function sharedAs(page: string, name: RegExp): string {
  const tag = (page.match(/<meta\b[^<>]*>/gi) ?? []).find((one) => name.test(one)) ?? '';
  return plainWords(/\bcontent\s*=\s*(["'])(.*?)\1/i.exec(tag)?.[2] ?? '');
}
/** What a page calls its site. */
export const siteOn = (page: string): string => sharedAs(page, /\bog:site_name\b/i);

const DAY = 24 * 60 * 60 * 1000;

/** A country's code, from the code or the name an address has for it. */
const codeOf = (country: string) => {
  const code = country.toUpperCase();
  return COUNTRY_CODES.includes(code) ? code : countryNamed(country);
};

/** Where a tag starts, escaped or not. "<5 years" in plain words isn't one. */
const TAG = /(?:<|&lt;|&#0*60;|&#x0*3c;)\/?[a-z]/i;
/** A description's markup. Many sites write it escaped, and some as text, a paragraph a line. */
function markupOf(description: string): Markup {
  if (TAG.test(description)) return { markup: description, escaped: true };
  const lines = description.split('\n').filter((line) => line.trim() !== '');
  return { markup: lines.map((line) => `<p>${line}</p>`).join('') };
}

/** What a line has from its end: a postcode where it has a number, and a country's code. */
const IN_A_LINE = /^(?:(.+), )?([A-Z]{2})(?:, [^,]*\d[^,]*)?$/;

/**
 * An address as a page's marks give it, in the shape scripts have it in. The careers sites that SAP
 * makes, most of those with marks, write it in one of two ways: in a line ("Haarlem, NL, 2011 AB"),
 * or in parts, a region cut to four letters and a country to two ("Föhrhafen", "Schl", "Ge").
 */
function addressFrom(address: Thing): Thing | string {
  const { streetAddress, addressLocality, addressRegion, addressCountry } = address;
  const hasParts = [addressLocality, addressRegion, addressCountry].some(Boolean);
  if (typeof streetAddress === 'string' && !hasParts) {
    const line = streetAddress.trim();
    const [, town = '', code = ''] = IN_A_LINE.exec(line) ?? [];
    if (codeOf(code) === undefined) return line;
    return { addressLocality: town, addressCountry: code };
  }
  const isCut = typeof addressRegion === 'string' && /^.{4}$/u.test(addressRegion);
  // "Ge" is of "Germany", and not Georgia's code.
  const isCountry =
    typeof addressCountry !== 'string' ||
    addressCountry.length !== 2 ||
    (codeOf(addressCountry) !== undefined && !/^\p{Lu}\p{Ll}$/u.test(addressCountry));
  return {
    addressLocality,
    ...(!(isCut && !namesState(addressRegion)) && { addressRegion }),
    ...(isCountry && { addressCountry }),
  };
}

const isThing = (value: unknown): value is Thing => typeof value === 'object' && value !== null;
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : [value]);
/** A place for each address that one has: SAP's sites have all of a job's in the one place. */
function placesApart(place: unknown): unknown[] {
  if (!isThing(place)) return [place];
  const addresses = listOf(place['address']).filter(isThing);
  if (addresses.length === 0) return [place];
  return addresses.map((address) => ({ ...place, address: addressFrom(address) }));
}

const isPosting = ({ '@type': types }: Thing): boolean =>
  listOf(types).some((type) => /(?:^|\/)JobPosting$/.test(String(type)));
/** What a thing's marks say by a name: `''` where they don't. */
const saidOf = (thing: Thing, name: string): string => {
  const said = thing[name];
  return typeof said === 'string' ? said.trim() : '';
};

/** Whether there's a word in something a page's marks say. */
const isSaid = (value: unknown): boolean =>
  isThing(value)
    ? Object.entries(value).some(([name, held]) => !name.startsWith('@') && isSaid(held))
    : typeof value === 'string' && value.trim() !== '';

/** What SAP's careers sites have a job in. */
const IS_SAPS = /\bjobDisplayShell\b/;

/**
 * The first posting with a title that a page's marks name, by itself or as what the page is mainly
 * about, as a script would have it. The others aren't written out: on a page that doesn't close them,
 * each can hold all that comes after it.
 *
 * SAP's sites leave the title out of a job's marks where an employer lays its page out in its own
 * way, and often what the job is about, whose it is and where. The title is still what the page is
 * shared by, the page's own title ends in the employer, its address has the town, and the rest is in
 * the posting's tag.
 */
function markedOn(page: string, at: string): string[] {
  const postings = thingsOn(page)
    .flatMap((thing) => [thing, ...listOf(thing['mainEntity']).filter(isThing)])
    .filter(isPosting);
  const isSaps = IS_SAPS.test(page);
  const titled = postings.find((one) => saidOf(one, 'title') !== '');
  const posting = titled ?? (isSaps ? postings[0] : undefined);
  if (posting === undefined) return [];
  const title = saidOf(posting, 'title') || sharedAs(page, /\bog:title\b/i);
  const jobLocation = listOf(posting['jobLocation']).flatMap(placesApart);
  const whose = listOf(posting['hiringOrganization']).map((one) =>
    isThing(one) ? one['name'] : one,
  );
  const leftOut = isSaps && {
    ...(saidOf(posting, 'description') === '' && { description: heldBy(posting) }),
    ...(!whose.some(isSaid) && {
      hiringOrganization: { name: titleOf(page).split(' | ').slice(1).at(-1) ?? '' },
    }),
    ...(!jobLocation.some(isSaid) && { jobLocation: { address: placeInAddress(at, title) } }),
  };
  return [JSON.stringify({ ...posting, title, jobLocation, ...leftOut })];
}

/** The most countries a place names. Some jobs name all of a part of the world, or of the whole. */
const MOST_NAMED = 20;
const NAMES = new Intl.DisplayNames('en', { type: 'region' });
/** Where a remote job can be done from, where it names more countries than that. */
function fromMany(from: readonly { country: string }[]) {
  // By their codes, as a state's name can be a country's too, and is only in its own.
  const codes = from.map(({ country }) => codeOf(country)).filter((code) => code !== undefined);
  const countries = new Map(codes.map((code) => [code, NAMES.of(code) ?? code]));
  if (countries.size <= MOST_NAMED) return undefined;
  const { places, ...where } = openTo(countries);
  return { ...where, places: [`Remote (${places.join(', ')})`] };
}

/** The job in a posting's data; `site` is what the site it's on is called. */
function jobFrom(said: NonNullable<ReturnType<typeof postingIn>>, site: () => string): JobPage {
  const { title, company, logo, place, places, from, facts, closesAt, description } = said;
  // A remote one is where people may apply from, whichever office it's under.
  const many = fromMany(from);
  const { countries, places: each } = many ?? {
    countries: everyCode((from.length > 0 ? from : places).map(({ country }) => codeOf(country))),
    places: from.length > 0 ? [remoteFrom(from)] : places.map(({ words }) => words),
  };
  return {
    ...(many && { regions: many.regions }),
    company: SAYS_NOTHING.test(company) ? site() : company,
    ...(logo !== undefined && { logo }),
    listed: {
      title,
      place,
      ...(each.length > 0 && { places: each }),
      ...(countries !== undefined && { countries }),
      ...facts,
      ...(description !== '' && { posting: [markupOf(description)] }),
    },
    // Through that day, wherever in the world it ends: a date is read as its start in UTC.
    ...(closesAt !== undefined && { until: closesAt + 2 * DAY }),
  };
}

/** The job a page's data says it has; none where it says none. `at` is the page's address. */
export function jobOnPage(page: string, at = ''): JobPage | undefined {
  const said = postingIn(dataOn(page)) ?? postingIn(markedOn(page, at));
  return said && jobFrom(said, () => siteOn(page));
}

/** The job in one posting's data, as a page of an employer's jobs has it for each. */
export function jobIn(posting: unknown): JobPage | undefined {
  const said = postingIn([JSON.stringify(posting)]);
  return said && jobFrom(said, () => '');
}
