import { COUNTRY_CODES, countryCodeOf } from '../bank/standing';
import { factsOf, momentOf, type Workplace } from '../jobs/facts';
import type { Markup } from './description';
import { everyCode, line, placesOf, postingOf, type Listed } from './listed';
import { postingAt } from './posting';
import { allIn, readXml, saidIn, type XmlElement } from './xml';

/*
 * An employer's jobs on Teamtailor, as the feed on its jobs page gives them: all of them, each with
 * its posting. Any page may read it, so it needs no site of its own in SPEC 2.7.
 */

/** Where an employer's feed is, by its name encoded. It stops at a hundred jobs unless asked. */
export const jobsAt = (company: string) =>
  `https://${company}.teamtailor.com/jobs.rss?per_page=1000`;

/**
 * The jobs in a feed that are its employer's own, by their IDs there. One with sites for its brands
 * lists all of theirs on its own, and those have no page on it.
 */
function jobsIn(answer: unknown): Map<string, XmlElement> | undefined {
  const feed = typeof answer === 'string' ? readXml(answer) : undefined;
  if (feed?.name !== 'rss') return undefined;
  const [site] = allIn(feed, 'channel');
  const employer = postingAt(saidIn(site, 'link'))?.company;
  return new Map(
    allIn(site, 'item').flatMap((item) => {
      const { company, job } = postingAt(saidIn(item, 'link')) ?? {};
      return job === undefined || company !== employer ? [] : [[job, item]];
    }),
  );
}

const NAMES = new Intl.DisplayNames('en', { type: 'region' });
/** The code of a place's country, which is a name there, or now and then a code. */
const codeOf = (place: XmlElement) => {
  const said = saidIn(place, 'country');
  return COUNTRY_CODES.includes(said) ? said : countryCodeOf(said);
};
/** A place by its town and country, in English where that's known. */
const wordsOf = (place: XmlElement) => {
  const code = codeOf(place);
  return line(
    saidIn(place, 'city'),
    code === undefined ? saidIn(place, 'country') : NAMES.of(code),
  );
};

const placesIn = (item: XmlElement) => allIn(allIn(item, 'locations')[0], 'location');

const countriesOf = (item: XmlElement) => everyCode(placesIn(item).map(codeOf));

/** Where a job is, with its countries where each of its places has one. */
function whereOf(item: XmlElement) {
  const words = placesIn(item).map(wordsOf);
  const countries = countriesOf(item);
  const place = words[0] ?? '';
  return { place, ...placesOf(place, words), ...(countries && { countries }) };
}

/** How it's worked, by the feed's word for how much of it is from home. "none" is also unsaid. */
const WORKED: Readonly<Record<string, Workplace>> = {
  fully: 'remote',
  hybrid: 'hybrid',
  onsite: 'onsite',
};

const piecesOf = (item: XmlElement): Markup[] => [{ markup: saidIn(item, 'description') }];

/** The jobs in an employer's feed, or nothing where it isn't one. */
export const teamtailorList = (answer: unknown): Listed[] | undefined => {
  const jobs = jobsIn(answer);
  return (
    jobs &&
    [...jobs].map(([job, item]) => ({
      job,
      title: saidIn(item, 'title'),
      ...whereOf(item),
      ...factsOf({
        postedAt: momentOf(saidIn(item, 'pubDate')),
        workplace: WORKED[saidIn(item, 'remoteStatus')],
      }),
      ...postingOf(piecesOf(item)),
    }))
  );
};

/** The posting of one job in a feed. */
export const teamtailorPosting = (answer: unknown, job: string): Markup[] | undefined => {
  const item = jobsIn(answer)?.get(job);
  return item && piecesOf(item);
};

/** The codes of the countries one job in a feed is in, or nothing where any place's isn't known. */
export const teamtailorCountries = (answer: unknown, job: string): string[] | undefined => {
  const item = jobsIn(answer)?.get(job);
  return item && countriesOf(item);
};
