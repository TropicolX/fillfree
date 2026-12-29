import { countryCodeOf } from '../../src/bank/standing';
import { namesState } from '../../src/bank/states';
import type { Named } from './gazetteer';
import { countryOfTown } from './towns';

/*
 * Where a job is, from the lines around its title on a page that has no data for it. A line is
 * taken for its place where a label says it is ("Location: Ystad"), or where it's nothing but places
 * and how much of the work is there ("Ystad, Sweden · Hybrid").
 */

/** What comes before a place, in the languages sites were seen to say it in. */
const LABEL = new RegExp(
  `^(?:${[
    '(?:(?:job|work|office) )?locations?|where|place of work|based in',
    'standorte?|einsatzorte?|arbeitsorte?|dienstort|ort',
    '(?:werk)?locatie|standplaats|plaats|arbetsort|placeringsort|plats|arbejdssted|arbeidssted|sted',
    'lieux?(?: de travail)?|localisation|ubicaci[oó]n|lugar(?: de trabajo)?|localiza[cç][aã]o',
    'sede(?: di lavoro)?|luogo di lavoro|lokalizacja|miejsce pracy|m[ií]sto v[yý]konu pr[aá]ce',
  ].join('|')})\\s*(?::\\s*|$)`,
  'iu',
);

/** What stands between two things a line says: "Engineering · London", "Remote / Full-time". */
const BETWEEN = /\s*[·•|]\s*|\s+\/\s+/u;
/** What stands between two places, or the parts of one. "OR" is Oregon. */
const PARTS = /[,;/()[\]]|\s[-–—]\s|\.\s|&|(?<!\p{L})(?:or|and|oder|und|ou|et|of|en|och)(?!\p{L})/u;
/** How much of the work is there, which can be all that's said beside a place, or instead of one. */
const HOW =
  /(?<!\p{L})(?:fully|open to|partly|remote(?:[- ](?:first|friendly|possible|only))?|hybride?|on[- ]?site|in[- ]?office|based|possible|home ?office|vor ort|sur site|office|area|greater|metro)(?!\p{L})/giu;
const IS_REMOTE = /(?<!\p{L})(?:remote|home ?office)(?!\p{L})/iu;
/** A house's number or a postcode. */
const NUMBERED = /[\p{L}\d-]*\d[\p{L}\d-]*/gu;

/** The longest line that's a place, and the most words of a part of one that isn't known. */
const LONGEST = 80;
const MOST_WORDS = 3;

/** What's around a title: lines before it and after, and what the links to its page say. */
export interface Around {
  before: readonly string[];
  after: readonly string[];
  said: readonly string[];
}

/** What's known of where a site's jobs can be: its own country, and what names mean. */
export interface Places {
  country?: string | undefined;
  named: (name: string) => Named | undefined;
}

/** Whether some words are the name of a place. One that few know has to be in the site's country. */
function isPlace(words: string, { country, named }: Places): boolean {
  if (countryOfTown(words) !== undefined || countryCodeOf(words) !== undefined) return true;
  return country !== undefined && named(words)?.country === country;
}

/** Whether a part of some words is a state: by its code alone, only after a town ("Ogden, UT"). */
const isState = (part: string, before: string | undefined, { named }: Places) =>
  namesState(part) && (part.length > 2 || (before !== undefined && named(before) !== undefined));

/** Whether words have nothing but places in them, or say only that the work is remote. */
function isOnlyPlaces(words: string, places: Places): boolean {
  // "US" and "DE" by themselves choose a page's country or its language.
  if (words.length > LONGEST || /^\p{Lu}{2}$/u.test(words)) return false;
  const parts = words
    .split(PARTS)
    .map((part) => part.replace(HOW, ' ').replace(NUMBERED, ' ').replace(/\s+/g, ' ').trim())
    .filter((part) => /\p{L}/u.test(part));
  if (parts.length === 0) return IS_REMOTE.test(words);
  const others = parts.filter(
    (part, at) => !isState(part, parts[at - 1], places) && !isPlace(part, places),
  );
  // Beside one that's known there can be one that isn't, such as a quarter or a small town.
  return (
    others.length * 2 <= parts.length &&
    others.every((part) => part.split(' ').length <= MOST_WORDS)
  );
}

/** What of a line is places, less what else it says: "London" of "Engineering · London". */
const placesOf = (line: string, places: Places): string =>
  line
    .split(BETWEEN)
    .filter((words) => isOnlyPlaces(words, places))
    // Half of a pair of brackets is left where a page breaks a line inside them.
    .map((words) => (words.includes('(') ? words : words.replace(')', '')))
    .join(' / ');

/** The place that the lines around a job's title say, or none as `''`. */
export function placeAround({ before, after, said }: Around, places: Places): string {
  for (const [at, line] of after.entries()) {
    const label = LABEL.exec(line)?.[0];
    if (label === undefined) continue;
    const words = line.slice(label.length).trim() || (after[at + 1] ?? '');
    // What the employer says there is a place, also where it isn't known for one.
    const place = placesOf(words, places) || words;
    if (place.length <= LONGEST && /\p{L}/u.test(place)) return place;
  }
  for (const line of [...said, ...after, ...before]) {
    const place = placesOf(line, places);
    if (place !== '') return place;
  }
  return '';
}
