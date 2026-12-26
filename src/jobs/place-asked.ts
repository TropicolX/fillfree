import { countriesIn, countryCodeOf } from '../bank/standing';
import { plain } from '../engine/fit';
import type { Where } from '../job-board/job';
import type { ListedJob } from '../job-board/listed';
import { partNamed, takesIn } from '../job-board/places';
import { groupNamed, groupsIn, regionsIn } from '../job-board/regions';

/*
 * What "Where" asks for on the Jobs page (SPEC 4.3). Employers write a place their own way ("Berlin",
 * "London, UK", "Remote, USA"), so a country asked for by name is looked for among a job's countries,
 * a part of the world as each of its countries, and only a town, or a part of a name still being
 * typed, in its place's words.
 */

/** A country "Where" names. */
interface CountryAsked {
  code: string;
  /** Its name's words, as they were typed. */
  words: readonly string[];
  /** Whether the name is only a part of it, as "Scotland" is. */
  part: boolean;
}

/** A part of the world "Where" names. The Nordics and others as small are countries it names. */
interface PartAsked {
  /** Its countries: none for "anywhere". */
  countries: ReadonlySet<string>;
  /** Its name's words, as they were typed. */
  words: readonly string[];
}

export interface PlaceAsked {
  /** The countries it names, any one of which will do, or any of `parts`. */
  countries: readonly CountryAsked[];
  parts: readonly PartAsked[];
  /** The words left, all of which a place has to have. */
  words: readonly string[];
}

/** The words of a place, as words are compared: no case, no accents. */
const wordsOf = (text: string): string[] => plain(text).split(' ').filter(Boolean);

/** The most words a country's name is written in: "United States of America". */
const LONGEST_NAME = 4;

/** The names of parts of a country, each read as that country's. */
const PART_OF_ONE = /^(?:england|northern ireland|scotland|wales)$/i;

/** "New" just before, or with a compass word between: "New Mexico" and "New South Wales". */
const AFTER_NEW = /(?:^| )new(?: (?:north|south|east|west))?$/i;

/** Reads what's typed in "Where": a longer name wins over one inside it, as in "South Sudan". */
export function placeAsked(where: string): PlaceAsked {
  const typed = where.split(/[\s,;/()]+/).filter(Boolean);
  const countries: CountryAsked[] = [];
  const parts: PartAsked[] = [];
  const left: string[] = [];
  let names = 0;
  let at = 0;
  while (at < typed.length) {
    const named = AFTER_NEW.test(left.join(' ')) ? undefined : namedAt(typed, at);
    if (named === undefined) left.push(typed[at] ?? '');
    else {
      // "Remote in Europe": the word before a name is no part of a place.
      if (/^in$/i.test(left.at(-1) ?? '')) left.pop();
      countries.push(...named.countries);
      parts.push(...named.parts);
      names++;
    }
    at += named?.long ?? 1;
  }
  // Nor are "or" and "and" between two.
  const words = names > 1 ? left.filter((word) => !/^(?:or|and|&)$/i.test(word)) : left;
  return { countries, parts, words: wordsOf(words.join(' ')) };
}

/** The country or part of the world named from one word on, and in how many words. */
function namedAt(typed: readonly string[], at: number) {
  for (let long = LONGEST_NAME; long > 0; long--) {
    const name = typed
      .slice(at, at + long)
      .join(' ')
      .replace(/^the /i, '');
    const words = wordsOf(name);
    const asked = (code: string) => ({ code, words, part: PART_OF_ONE.test(name) });
    const code = countryCodeOf(name);
    if (code !== undefined) return { countries: [asked(code)], parts: [], long };
    const part = partNamed(name);
    if (part !== undefined) return { countries: [], parts: [{ countries: part, words }], long };
    const group = groupNamed(name);
    if (group !== undefined) return { countries: group.map(asked), parts: [], long };
  }
  return undefined;
}

/** The countries of all that's named, by their codes. */
export const countriesNamed = ({ countries, parts }: PlaceAsked): string[] => [
  ...countries.map(({ code }) => code),
  ...parts.flatMap((part) => [...part.countries]),
];

/** Countries, and the parts of the world that take others in. */
type Places = Pick<Where, 'countries' | 'regions'>;

/** Whether a country is one of them, or in one of the parts. */
const cover = ({ countries, regions }: Places, code: string): boolean =>
  countries.includes(code) || regions.some((region) => takesIn(region, code));

/** The places words name. */
const readIn = (words: string): Places => ({
  countries: [...countriesIn(words), ...groupsIn(words)],
  regions: regionsIn(words),
});

/** What a place rules out, to the end of its brackets: "Remote, worldwide except the US". */
const RULED_OUT = /\b(?:except|exclud(?:es|ing)|outside|not (?:available )?in)\b([^()[\];|]*)/i;
const ruledOutBy = (place: string) => readIn(RULED_OUT.exec(place)?.[1] ?? '');
/** What's left of a place's words without that. */
const ruledIn = (place: string) => place.replace(RULED_OUT, '');

/** The places a job's own words name, kept: they're slow to read for thousands. */
const named = new WeakMap<ListedJob, Places>();
function namedBy(job: ListedJob): Places {
  const known = named.get(job);
  if (known !== undefined) return known;
  const { countries, regions } = readIn(ruledIn(job.place));
  const out = ruledOutBy(job.place);
  const left = { countries: countries.filter((code) => !cover(out, code)), regions };
  named.set(job, left);
  return left;
}

/** Where a job is, as the job board says, or else as its place's words do. */
const whereOf = (job: ListedJob) => job.said ?? namedBy(job);

/**
 * Whether a job is in a country asked for: as the job board says, or as its place's words do, so
 * "Atlanta, Georgia", in the US, is still found by "Georgia". A part of a country is only ever in
 * the words: the board says a job in Leeds is in the UK, not that it isn't in Scotland.
 */
export function isIn(job: ListedJob, placeWords: readonly string[], asked: CountryAsked): boolean {
  const { code, words, part } = asked;
  const says = job.said?.countries;
  const saysName = () => words.every((word) => placeWords.includes(word));
  if (part) return saysName() && (says === undefined || says.includes(code));
  if (says?.includes(code) === true) return true;
  // Where the board says, the words are read only if they have the name: reading tens of thousands
  // of places would hold the typing up.
  return (says === undefined || saysName()) && namedBy(job).countries.includes(code);
}

/** Whether a job is open to anywhere, as "Remote, worldwide" is. "Anywhere in the US" isn't. */
function isAnywhere(job: ListedJob): boolean {
  const { countries, regions } = whereOf(job);
  if (countries.length + regions.length === 0) return /\banywhere\b/i.test(job.place);
  return regions.includes('anywhere');
}

/** Whether a place has a name in it, its words one after another. */
const hasName = (placeWords: readonly string[], name: readonly string[]): boolean =>
  name.every((word) => placeWords.includes(word)) &&
  ` ${placeWords.join(' ')} `.includes(` ${name.join(' ')} `);

/**
 * Whether a job is in a part of the world: in one of its countries, or open to some of it or to all
 * of it, as "Remote, EU" and "Remote, EMEA" both are to Europe. Not every part is one the job board
 * reads in a place, so one whose place has its name is there too.
 */
export function isInPart(job: ListedJob, placeWords: readonly string[], asked: PartAsked): boolean {
  const part = asked.countries;
  if (part.size === 0) return isAnywhere(job);
  const { countries, regions } = whereOf(job);
  if (countries.some((code) => part.has(code))) return true;
  // Named only in what it rules out, it isn't there.
  if (hasName(placeWords, asked.words)) return hasName(wordsOf(ruledIn(job.place)), asked.words);
  const isWider = regions.length > 0 || isAnywhere(job);
  return isWider && [...part].some((code) => isOpenTo(job, code));
}

/**
 * Whether a job is open to someone in a country: one of its own, or in a part of the world it's open
 * to, as "Remote, Europe" is to Sweden. One that says nothing of where isn't known to be.
 */
export function isOpenTo(job: ListedJob, code: string): boolean {
  return (cover(whereOf(job), code) || isAnywhere(job)) && !cover(ruledOutBy(job.place), code);
}
