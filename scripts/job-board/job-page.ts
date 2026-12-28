import type { Markup } from '../../src/boards/description';
import { everyCode, type Listed } from '../../src/boards/listed';
import { COUNTRY_CODES, countryCodeOf } from '../../src/bank/standing';
import { plainWords } from '../../src/feed/plain-words';
import { postingIn, remoteFrom } from '../../src/page/posting/posting-data';

/*
 * The job on a page of an employer's own site, from the page's own data: what search engines read a
 * job by, in the page's `ld+json` scripts (`posting-data.ts`). Nothing else on it is read.
 */

export interface JobPage {
  listed: Omit<Listed, 'job'>;
  /** Whose it is, as the page says it; none as `''`. */
  company: string;
  /** When it closes, where it says. */
  until?: number;
}

/**
 * Each script on a page: its tag's attributes, and what it holds, to the page's end where it's never
 * closed. Its tag is looked at apart, so that a broken page takes no longer than another.
 */
const SCRIPT = /<script\b([^<>]*)>([\s\S]*?)(?:<\/script\b|$)/gi;
const IS_DATA = /\btype\s*=\s*["']?application\/ld(?:\+|&#x2b;|&#43;)json\b/i;
const dataOn = (page: string): string[] =>
  [...page.matchAll(SCRIPT)].flatMap(([, tag = '', held = '']) => (IS_DATA.test(tag) ? held : []));

/**
 * A name that says nothing of whose job it is: only marks, a system's own code for a company
 * ("KLPKLPUS"), or something with a date ("Posting Date: 04/01/2027").
 */
const SAYS_NOTHING = /^(?:[^\p{L}\p{N}]+|([A-Z]{3,4})\1[A-Z]{2}|.*\d\/ ?\d{1,2}\/ ?\d{4}.*)$/u;
/** What a page calls its site, for whoever shares it: `''` where it doesn't. */
function siteOn(page: string): string {
  const tags = page.match(/<meta\b[^<>]*>/gi) ?? [];
  const tag = tags.find((one) => /\bog:site_name\b/i.test(one)) ?? '';
  return plainWords(/\bcontent\s*=\s*(["'])(.*?)\1/i.exec(tag)?.[2] ?? '');
}

const DAY = 24 * 60 * 60 * 1000;

/** A country's code, from the code or the name an address has for it. */
const codeOf = (country: string) => {
  const code = country.toUpperCase();
  return COUNTRY_CODES.includes(code) ? code : countryCodeOf(country);
};

/** Where a tag starts, escaped or not. "<5 years" in plain words isn't one. */
const TAG = /(?:<|&lt;|&#0*60;|&#x0*3c;)\/?[a-z]/i;
/** A description's markup. Many sites write it escaped, and some as text, a paragraph a line. */
function markupOf(description: string): Markup {
  if (TAG.test(description)) return { markup: description, escaped: true };
  const lines = description.split('\n').filter((line) => line.trim() !== '');
  return { markup: lines.map((line) => `<p>${line}</p>`).join('') };
}

/** The job a page's data says it has; none where it says none. */
export function jobOnPage(page: string): JobPage | undefined {
  const said = postingIn(dataOn(page));
  if (said === undefined) return undefined;
  const { title, company, place, places, from, facts, closesAt, description } = said;
  // A remote one is where people may apply from, whichever office it's under.
  const countries = everyCode(
    (from.length > 0 ? from : places).map(({ country }) => codeOf(country)),
  );
  const each = from.length > 0 ? [remoteFrom(from)] : places.map(({ words }) => words);
  return {
    company: SAYS_NOTHING.test(company) ? siteOn(page) : company,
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
