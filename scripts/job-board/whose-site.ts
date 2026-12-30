import { domainToUnicode } from 'node:url';
import { COUNTRY_CODES } from '../../src/bank/standing';
import { shownName } from '../../src/feed/add-employer';
import { domainOf } from '../../src/research/site';
import { cleaned, titleOf } from './company';
import { siteOn } from './job-page';
import { isCalled, isNamedFor } from './logo-whose';

/*
 * Whose an employer's own site is, and which country it's in, by its front page and its address. Its
 * jobs' pages don't say either where they have no data for search engines.
 */

/** What stands between a name and what else is said beside it, or nothing: "Kelpline | Night boats". */
const APART = /(?:^|\s+)[-–—|·•→]+(?:\s+|$)|[:;]\s+/;
/** A name no company goes by, which a site can have on its pages for its own. */
const IS_NOBODY =
  /^(?:home(?:page)?|careers?|jobs?|welcome|website|my site|blog|index|start(?:seite)?)$/i;

/** What a site for a company's jobs has after the name: "Kelpline Career Site". */
const ITS_JOBS = /\s+(?:career site|jobs|karriere|recruitment|vacatures)$/i;
/** Systems for careers sites that are each a company's own, by the first name in its address. */
const SYSTEMS = new Set([
  'applicantpool.com',
  'applicantpro.com',
  'catsone.com',
  'csod.com',
  'current-vacancies.com',
  'eightfold.ai',
  'freshteam.com',
  'gupy.io',
  'isolvedhire.com',
  'jobsoid.com',
  'keka.com',
  'mysmarthire.com',
  'reachmee.com',
  'recman.page',
  'softgarden.io',
  'trakstar.com',
  'welcomekit.co',
]);

/** The longest a name is, in words, where the address has only its start: past that it's a sentence. */
const MOST_WORDS = 5;

/** The names some words of a page can be, in their order. */
const namesIn = (words: string): string[] =>
  words
    .replace(/[®™©]/g, '')
    .split(APART)
    .flatMap((part) => cleaned(part.replace(ITS_JOBS, '')) ?? [])
    .filter((name) => !IS_NOBODY.test(name));

/**
 * What the company goes by whose site a front page is: the name on it that its address has too, else
 * the one it has both for itself and in its title, else its address's own, as words. On a system's
 * domain that's never the system's.
 */
export function ownerOf(host: string, front: string): string {
  // The whole host, as a name that's a number would be read as an address: "3600" as 0.0.14.16.
  const written = domainToUnicode(host);
  const on = domainOf(written) ?? { name: host, domain: host };
  const system = SYSTEMS.has(on.domain) ? on.name : undefined;
  // Some have a part of the system's own between the two: "kelpline.hire.trakstar.com".
  const [first] = written.replace(/^www\./, '').split('.');
  const name = (system === undefined ? undefined : first) ?? on.name;
  const theirs = (words: string) =>
    namesIn(words).filter((one) => system === undefined || !isNamedFor(system, one));
  const [site, title] = [theirs(siteOn(front)), theirs(titleOf(front))];
  const either = [...site, ...title];
  const isShort = (one: string) => one.split(' ').length <= MOST_WORDS;
  return (
    either.find((one) => isCalled(name, one)) ??
    either.find((one) => isShort(one) && isNamedFor(name, one)) ??
    site.find((one) => title.includes(one)) ??
    shownName(name)
  );
}

/** The countries' endings that are sold for what they say, or by few of whom are there. */
const SOLD = new Set(
  [
    'ag ai as bi bz cc cf co cx fm ga gd gg gl gq gs im io la ly me ml ms nu pw sc sh sm so st sx',
    'tk to tt tv vc vg ws',
  ].flatMap((some) => some.split(' ')),
);

/** The country that a site's address ends in, where that says so: "SE" of "kelpline.se". */
export function countryOf(host: string): string | undefined {
  const ending = host.split('.').at(-1) ?? '';
  if (SOLD.has(ending)) return undefined;
  const code = ending === 'uk' ? 'GB' : ending.toUpperCase();
  return COUNTRY_CODES.includes(code) ? code : undefined;
}
