import type { Markup } from '../../src/boards/description';
import { everyCode, type Listed } from '../../src/boards/listed';
import { COUNTRY_CODES, countryCodeOf } from '../../src/bank/standing';
import { postingIn } from '../../src/page/posting/posting-data';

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

const DATA =
  /<script\b[^>]*\btype\s*=\s*["']?application\/ld(?:\+|&#x2b;|&#43;)json\b[^>]*>([\s\S]*?)<\/script\s*>/gi;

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
  const said = postingIn([...page.matchAll(DATA)].map(([, script = '']) => script));
  if (said === undefined) return undefined;
  const { title, company, place, places, facts, closesAt, description } = said;
  const countries = everyCode(places.map(({ country }) => codeOf(country)));
  return {
    company,
    listed: {
      title,
      place,
      ...(places.length > 0 && { places: places.map(({ words }) => words) }),
      ...(countries !== undefined && { countries }),
      ...facts,
      ...(description !== '' && { posting: [markupOf(description)] }),
    },
    // Through that day, wherever in the world it ends: a date is read as its start in UTC.
    ...(closesAt !== undefined && { until: closesAt + 2 * DAY }),
  };
}
