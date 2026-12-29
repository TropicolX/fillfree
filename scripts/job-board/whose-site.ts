import { COUNTRY_CODES } from '../../src/bank/standing';
import { shownName } from '../../src/feed/add-employer';
import { domainOf } from '../../src/research/site';
import { cleaned, titleOf } from './company';
import { siteOn } from './job-page';
import { isNamedFor } from './logo-whose';

/*
 * Whose an employer's own site is, and which country it's in, by its front page and its address. Its
 * jobs' pages don't say either where they have no data for search engines.
 */

/** What stands between a name and what else is said beside it: "Kelpline | Night boats". */
const APART = /\s+[-–—|·•→]+\s+|[:;]\s+/;
/** A name no company goes by, which a site can have on its pages for its own. */
const IS_NOBODY =
  /^(?:home(?:page)?|careers?|jobs?|welcome|website|my site|blog|index|start(?:seite)?)$/i;

/** The names some words of a page can be, in their order. */
const namesIn = (words: string): string[] =>
  words
    .replace(/[®™©]/g, '')
    .split(APART)
    .flatMap((part) => cleaned(part) ?? []);

/**
 * What the company goes by whose site a front page is: the name on it that its address has too, else
 * the one it has both for itself and in its title, else its address's own, as words.
 */
export function ownerOf(host: string, front: string): string {
  const { name } = domainOf(host) ?? { name: host };
  const [site, title] = [namesIn(siteOn(front)), namesIn(titleOf(front))];
  return (
    [...site, ...title].find((one) => isNamedFor(name, one)) ??
    site.find((one) => title.includes(one) && !IS_NOBODY.test(one)) ??
    shownName(name)
  );
}

/** The countries' endings that are sold for what they say, or by few of whom are there. */
const SOLD = new Set(
  'ag ai as bi cc co fm gg gl im io la ly me ms nu pw sc sh sm so st sx tk to tt tv vc ws'.split(
    ' ',
  ),
);

/** The country that a site's address ends in, where that says so: "SE" of "kelpline.se". */
export function countryOf(host: string): string | undefined {
  const ending = host.split('.').at(-1) ?? '';
  if (SOLD.has(ending)) return undefined;
  const code = ending === 'uk' ? 'GB' : ending.toUpperCase();
  return COUNTRY_CODES.includes(code) ? code : undefined;
}
