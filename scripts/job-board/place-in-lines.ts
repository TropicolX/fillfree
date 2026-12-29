import { countryCodeOf } from '../../src/bank/standing';
import { namesState } from '../../src/bank/states';
import { groupNamed, regionNamed } from '../../src/job-board/regions';
import type { Towns } from './gazetteer';
import { FOR_ANYONE, isLikeTitle, type Titles } from './known-titles';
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

/**
 * What stands between two things a line says: "Engineering · London", "Remote / Full-time". So does
 * what says that a title is for anyone, which has some of the same signs: "Matros (m/w/d), Ystad".
 */
const BETWEEN = new RegExp(String.raw`${FOR_ANYONE}|all genders|\s*[·•|]\s*|\s+/\s+`, 'iu');
/** What stands between two places, or the parts of one, but not in "St. Louis". */
const APART = /([,;/()[\]]|\s[-–—]\s|(?<!(?<!\p{L})(?:St|Ste|Ft|Mt))\.\s)/u;
/**
 * What joins two places, which can be in the name of one too: "Trinidad & Tobago". "OR" is Oregon,
 * and no place comes after the "and" of "Reading and writing".
 */
const JOINED = /(&|(?<!\p{L})(?:or|and|oder|und|ou|et|of|en|och) (?=\p{Lu}|remote|hybrid|$))/u;
/** How much of the work is there, which can be all that's said beside a place, or instead of one. */
const HOW =
  /(?<!\p{L})(?:fully|open to|partly|remote(?:[- ](?:first|friendly|possible|only))?|hybride?|on[- ]?site|in[- ]?office|based|possible|home ?office|vor ort|sur site|office|area|greater|metro)(?!\p{L})/giu;
const IS_REMOTE = /(?<!\p{L})(?:remote|home ?office)(?!\p{L})/iu;
/** A house's number or a postcode. */
const NUMBERED = /[\p{L}\d-]*\d[\p{L}\d-]*/gu;

/** The longest line that's a place, and the most words of a part of one that isn't known. */
const LONGEST = 80;
const MOST_WORDS = 3;

/** Small towns' names that a page has for something else, on a line of their own. */
const ALSO_WORDS = new RegExp(
  `^(?:${[
    'bank|commerce|demo|energy|engineer|english|from|grain|industry|law|march|may|name|opportunity',
    'pay|plan|portal|post|roles|run|send|share|spanish|start|success|talent|welcome',
    'best|br[uü]cken|buchen|carri[eè]re|senden|stelle',
  ].join('|')})$`,
  'iu',
);

/** What's around a title: lines before it and after, and what the links to its page say. */
export interface Around {
  before: readonly string[];
  after: readonly string[];
  said: readonly string[];
}

/** What's known of where a site's jobs can be, and of titles. */
export interface Places extends Towns {
  /** The site's own country. */
  country?: string | undefined;
  titles: Titles;
}

/** Whether some words are the name of a place. One that few know has to be in the site's country. */
function isPlace(words: string, { country, named }: Places): boolean {
  const isIts =
    country !== undefined && !ALSO_WORDS.test(words) && named(words)?.country === country;
  return isIts || [countryOfTown, countryCodeOf, regionNamed, groupNamed].some((of) => of(words));
}

/** Some words without how much of the work is there, and without numbers. */
const bare = (words: string): string =>
  words
    .replace(HOW, ' ')
    .replace(NUMBERED, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s-]+|[\s-]+$/g, '');
const hasLetters = (words: string): boolean => /\p{L}/u.test(words);

/** Whether a part of some words is a state: by its code alone, only after a town ("Ogden, UT"). */
const isState = (part: string, before: string | undefined, { isTown }: Places) =>
  namesState(part) && (part.length > 2 || (before !== undefined && isTown(before)));

/** A part of some words: how it's written, with what stands before it, and what it says. */
interface Part {
  before: string;
  text: string;
  says: string;
}

/** The parts of some words, a name that's known in one. */
function partsOf(words: string, places: Places): Part[] {
  const isKnown = (text: string) => isPlace(text.trim(), places);
  // Every other one is what stands between two parts.
  const all = words
    .split(APART)
    .flatMap((text, at) => (at % 2 === 1 || isKnown(text) ? [text] : text.split(JOINED)));
  return all.flatMap((text, at) =>
    at % 2 === 1
      ? []
      : [{ before: all[at - 1] ?? '', text, says: isKnown(text) ? text.trim() : bare(text) }],
  );
}

/**
 * The places in some words that have little else, less a job's title before or after them ("Diver,
 * Oslo"), or words that say only that the work is remote. Else `''`.
 */
function placesIn(words: string, places: Places): string {
  if (words.length > LONGEST) return '';
  const all = partsOf(words, places);
  // Some jobs are named for their town alone, so one that's known isn't a title.
  const isTitle = ({ says }: Part) => isLikeTitle(places.titles, says) && !isPlace(says, places);
  const isIts = (part: Part) => hasLetters(part.text) && !isTitle(part);
  const parts = all.slice(Math.max(all.findIndex(isIts), 0), all.findLastIndex(isIts) + 1);
  const text = parts.map(({ before, text }, at) => (at === 0 ? text : before + text)).join('');
  const said = parts.filter(({ says }) => hasLetters(says));
  if (said.length === 0) return IS_REMOTE.test(text) ? text.trim() : '';
  const others = said.filter(
    ({ says }, at) => !isState(says, said[at - 1]?.says, places) && !isPlace(says, places),
  );
  // Beside one that's known there can be one that isn't, such as a quarter or a small town.
  if (others.length * 2 > said.length) return '';
  return others.some(({ says }) => says.split(' ').length > MOST_WORDS) ? '' : text.trim();
}

/** What of a line is places, less what else it says: "London" of "Engineering · London". */
function placesOf(line: string, places: Places): string {
  const pieces = line.split(BETWEEN).map((words) => ({
    // By themselves "US" and "DE" choose a page's country or its language.
    isCode: /^\p{Lu}{2}$/u.test(words),
    // A page can break a line inside a pair of brackets.
    says: placesIn(words, places).replace(/\([^)]*$/, '$&)'),
  }));
  const found = pieces.filter(({ says }) => says !== '');
  return found.every(({ isCode }) => isCode) ? '' : found.map(({ says }) => says).join(' / ');
}

/** What a site's menu calls a page about where the company is, which has another link after it. */
const IN_MENU = /^(?:lieux|locations|standorte|where)$/i;

/** What a label says the place is, among some lines: beside it, or on the line after it. */
function labelledIn(lines: readonly string[], places: Places): string {
  for (const [at, line] of lines.entries()) {
    const label = LABEL.exec(line)?.[0];
    if (label === undefined) continue;
    const beside = line.slice(label.length).trim();
    const words = beside || (lines[at + 1] ?? '');
    const found = placesOf(words, places);
    if (hasLetters(bare(found))) return found;
    // What the employer says there is a place, also where it isn't known for one. A menu's next
    // link isn't, nor another thing with its own label: "Hours: 40 a week".
    if (words.length > LONGEST || IN_MENU.test(line) || words.includes(':')) continue;
    if (IS_REMOTE.test(words) || hasLetters(bare(words))) return words;
  }
  return '';
}

/** The place that the lines around a job's title say, or none as `''`. */
export function placeAround({ before, after, said }: Around, places: Places): string {
  const labelled = [after, said, before].map((lines) => labelledIn(lines, places));
  const others = [...said, ...after, ...before].map((line) => placesOf(line, places));
  return [...labelled, ...others].find((place) => place !== '') ?? '';
}
