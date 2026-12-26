import { factsOf, momentOf, payOf, Workplace, workplaceOf } from '../jobs/facts';
import type { Markup } from './description';
import { placesOf, postingOf, type Listed } from './listed';
import { allIn, readXml, saidIn, type XmlElement } from './xml';

/*
 * An employer's jobs on Personio, as the feed beside its jobs page gives them: all of them, each
 * with its posting in the feed's language, or none where it isn't written in that. Any page may
 * read it, so it needs no site of its own in SPEC 2.7.
 */

/**
 * Where an employer's feed is in its own language, mostly German, by its name encoded. Its page is
 * the same on `.de` and `.com`.
 */
export const positionsAsWritten = (company: string) => `https://${company}.jobs.personio.de/xml`;

/** Where it's in English, which is asked for first: the language fillfree reads best. */
export const positionsAt = (company: string) => `${positionsAsWritten(company)}?language=en`;

/** The jobs in a feed, or nothing where the answer isn't one. */
function positionsIn(answer: unknown): XmlElement[] | undefined {
  const feed = typeof answer === 'string' ? readXml(answer) : undefined;
  return feed?.name === 'workzag-jobs' ? allIn(feed, 'position') : undefined;
}

/** An employer's offices a job is at, its first before the others, by the names it gave them. */
const officesOf = (position: XmlElement) => [
  saidIn(position, 'office'),
  ...allIn(allIn(position, 'additionalOffices')[0], 'office').map(({ words }) => words.trim()),
];

/**
 * Where a job is, and how it's worked. Employers name offices "Remote" and "Hybrid" to say the
 * second, and those are no place. One that can be done from home or at an office is remote too.
 */
function whereOf(position: XmlElement) {
  const offices = officesOf(position);
  const ways = offices.map(workplaceOf);
  const places = offices.filter((_, index) => ways[index] === undefined);
  const place = places[0] ?? '';
  return {
    where: { place, ...placesOf(place, places) },
    workplace: Workplace.options.find((way) => ways.includes(way)),
  };
}

/** What it pays, where it says: "monthly", in amounts such as "4200.00". */
function paysOf(position: XmlElement) {
  const [pay] = allIn(position, 'salaryInformation');
  return payOf({
    currency: saidIn(pay, 'currencyCode'),
    min: Number(saidIn(pay, 'min')),
    max: Number(saidIn(pay, 'max')),
    per: saidIn(pay, 'type').replace(/ly$/, ''),
  });
}

/** A posting's markup, a piece for each of its parts under the title its employer gave it. */
const piecesOf = (position: XmlElement): Markup[] =>
  allIn(allIn(position, 'jobDescriptions')[0], 'jobDescription').map((part) => {
    const title = saidIn(part, 'name');
    return { markup: saidIn(part, 'value'), ...(title !== '' && { under: [title] }) };
  });

/** The jobs in an employer's feed, or nothing where it isn't one. */
export const personioList = (answer: unknown): Listed[] | undefined =>
  positionsIn(answer)?.map((position) => {
    const { where, workplace } = whereOf(position);
    return {
      job: saidIn(position, 'id'),
      title: saidIn(position, 'name'),
      ...where,
      ...factsOf({
        postedAt: momentOf(saidIn(position, 'createdAt')),
        workplace,
        pay: paysOf(position),
      }),
      ...postingOf(piecesOf(position)),
    };
  });

/** The places one job in a feed is at, in its employer's words. */
export const personioPlaces = (answer: unknown, job: string): string[] | undefined => {
  const position = positionsIn(answer)?.find((each) => saidIn(each, 'id') === job);
  return position && officesOf(position);
};
