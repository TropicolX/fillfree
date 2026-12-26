import { COUNTRY_CODES, countriesIn, countryCodeOf } from '../../src/bank/standing';
import { countryOfState, namesState } from '../../src/bank/states';
import { plain } from '../../src/engine/fit';
import type { Where } from '../../src/job-board/job';
import { groupsIn, regionsIn } from '../../src/job-board/regions';
import type { Named } from './gazetteer';
import { countriesOfTownsIn, countryOfTown } from './towns';

/*
 * Where a job is, from the line its employer's board gives ("London, UK", "Remote - US",
 * "San Francisco, CA | New York City, NY"): the countries, for the person to choose their jobs by.
 */

const REMOTE = /\b(remote|anywhere|work from home|home[- ]?(based|office)|wfh|distributed)\b/i;
/** Where it's said not to be: "Onsite, no remote". */
const NOT_REMOTE =
  /\b(no|not|non)[- ](fully[- ])?remote\b|\bremote( work)?( is)? ?(not|isn['’]t) (possible|available|allowed|offered|an option)\b(?! in)/i;

/**
 * Words that rule out what comes after them, to the end of the brackets or the place: "(except
 * Canada)", "Europe, not the UK". "NO" is Norway, and "No. 4" a house's number.
 */
const RULED_OUT =
  /\b(?:[Ee]xcept|[Ee]xclud(?:es|ing)|[Ee]xcl|[Oo]ther than|[Oo]utside|[Nn]ot|NOT|[Nn]o(?!\.))\b([^()[\];|\n]*)/g;

/** Countries as their own people write them, and as some boards shorten them; "Québec" too. */
const LOCAL_NAMES: Readonly<Record<string, string>> = {
  deutschland: 'DE',
  osterreich: 'AT',
  schweiz: 'CH',
  suisse: 'CH',
  espana: 'ES',
  italia: 'IT',
  polska: 'PL',
  brasil: 'BR',
  maroc: 'MA',
  nederland: 'NL',
  belgie: 'BE',
  belgique: 'BE',
  sverige: 'SE',
  norge: 'NO',
  danmark: 'DK',
  suomi: 'FI',
  korea: 'KR',
  quebec: 'CA',
  ind: 'IN',
  can: 'CA',
  ksa: 'SA',
};

/** Words of a place that aren't its name. "IN" and "OR" in capitals are states. */
const AROUND =
  /\b(remote([- ](first|friendly|position|only|accepted|ok))?|hybrid|on-?site|in[- ]office|(head )?office|hq|headquarters?|hub|campus|greater|metro(politan)?( area)?|area|region|downtown|central|flexible|fully|travel[- ]required|any location|home[- ]?based|based|(province|state)( of)?)\b/gi;
const SMALL = /\b(in|the|from|within)\b/g;
/** A house number or a postcode. */
const NUMBERED = /[\p{L}\d]*\d[\p{L}\d-]*/gu;

/** Several places in one line. "Portland, OR" isn't two. */
const BETWEEN_PLACES = /[;|/•\n]| or | & /;
/** A place's own parts: "London, UK", "Canada - Toronto", "Montreal (Quebec, Canada)". */
const BETWEEN_PARTS = /[,()[\]:]|\s[-–—]+\s|(?<=^[A-Z]{2})-|(?<=^[A-Z]{2}-[A-Z]{2})-/;

/** Countries whose states have codes that are a state's of the US too: "Chennai, TN". */
const OWN_STATES = new Set(['BR', 'IN', 'MX']);

/**
 * The country a state's name or code says, in the part after a town's: the US's, Canada's or
 * Australia's. A code alone says nothing ("CA", "IN"), and a town that's known can say otherwise.
 */
function countryByState(part: string | undefined, town: string | undefined): string | undefined {
  if (part === undefined || !namesState(part)) return undefined;
  const code = part.replace(/\./g, '');
  const isCode = code.length <= 3 && code === code.toUpperCase();
  const home = town === undefined ? undefined : countryOfTown(town);
  if (isCode && town === undefined) return undefined;
  // "Toronto, CA", "Berlin, DE", "Chennai, TN", and "Tbilisi, Georgia".
  if (home !== undefined && home === countryCodeOf(part)) return home;
  if (isCode && home !== undefined && (home === code || OWN_STATES.has(home))) return home;
  // "Ontario, CA": the province, not a town of California.
  if (code === 'CA' && town !== undefined && countryOfState(town, '+1') === 'CA') return 'CA';
  // "London, New York" is two towns.
  if (home !== undefined && home !== 'US' && countryOfTown(part) !== undefined) return undefined;
  const calling = home === 'AU' ? ['+61', '+1'] : ['+1', '+61'];
  return calling.flatMap((phone) => countryOfState(part, phone) ?? [])[0] ?? 'US';
}

/** The country, or the countries, a part names where it isn't a state's or a known town's. */
function countriesNamed(part: string): string[] {
  if (countryOfTown(part) !== undefined || namesState(part)) return [];
  const local = LOCAL_NAMES[plain(part)];
  if (local !== undefined) return [local];
  if (COUNTRY_CODES.includes(part)) return [part];
  return countriesIn(part).filter((code) => code !== 'EU');
}

/** A place's parts by their names, without a number or what isn't one: "Remote - Oslo" is Oslo. */
const partsOf = (place: string): string[] =>
  place
    .split(BETWEEN_PARTS)
    .map((part) => part.replace(NUMBERED, ' ').replace(AROUND, ' ').replace(SMALL, ' '))
    .map((part) => part.replace(/\s+/g, ' ').replace(/^[\s.-]+|[\s-]+$/g, ''))
    // "Boston MA", "Northern VA".
    .flatMap((part) => (namesState(part.slice(-2)) ? part.split(/ (?=[A-Z]{2}$)/) : [part]))
    .filter((part) => part !== '');

/** The countries one place names, and where it names none, those of its towns. */
function countriesOf(place: string): string[] {
  const parts = partsOf(place);
  const named = parts.flatMap((part, index) => {
    const state = countryByState(part, parts[index - 1]);
    // A state's or a country's name can be a town's: "Lebanon, PA", "Victoria, Texas".
    const next = countryByState(parts[index + 1], part);
    if (next !== undefined && next !== state) return [];
    return state === undefined ? countriesNamed(part) : [state];
  });
  if (named.length > 0) return named;
  return parts.flatMap((part) => countryOfTown(part) ?? countriesOfTownsIn(part));
}

/** Where one of a job's places is. "Anywhere" is the whole world only where nowhere is named. */
function placeIn(place: string): Pick<Where, 'countries' | 'regions'> {
  const countries = [...countriesOf(place), ...groupsIn(place)];
  const regions = regionsIn(place);
  if (/\banywhere\b/i.test(place) && countries.length + regions.length === 0) {
    regions.push('anywhere');
  }
  return { countries, regions };
}

/**
 * What's left of a line's words after "no" or "except": without the places they rule out, up to
 * the first thing that isn't one. "Not the UK, Spain" leaves nothing, and "No sponsorship, Remote -
 * US" all of it.
 */
function notRuledOut(after: string): string {
  const pieces = after.split(/(?=,|\s[-–—]\s)/);
  const kept = pieces.findIndex((piece) => {
    const { countries, regions } = placeIn(piece);
    return countries.length + regions.length === 0;
  });
  return kept === -1 ? '' : pieces.slice(kept).join('');
}

/** Where a job is, from its board's words for it. */
export function whereIn(words: string): Where {
  const places = words
    .replace(RULED_OUT, (_, after: string) => notRuledOut(after))
    .split(BETWEEN_PLACES)
    .map(placeIn);
  return {
    countries: [...new Set(places.flatMap(({ countries }) => countries))],
    regions: [...new Set(places.flatMap(({ regions }) => regions))],
    remote: words
      .split(BETWEEN_PLACES)
      .some((place) => REMOTE.test(place) && !NOT_REMOTE.test(place)),
  };
}

/** What a word before a floor's, a building's or a street's number is: not a town ("Level 5"). */
const NUMBERED_AFTER = /\p{L}\s*\d{1,3}\b/u;

/**
 * The countries of a job whose places name none a reader of them knows (`whereIn`), by its towns:
 * the biggest in each place that `named` has. "Bochum - Wattenscheid" is in Germany.
 */
export const countriesByTown = (
  places: readonly string[],
  named: (name: string) => Named | undefined,
): string[] => {
  // All of what's ruled out goes, as a place unknown to `whereIn` isn't told from other words.
  const each = places.flatMap((words) => words.replace(RULED_OUT, ' ').split(BETWEEN_PLACES));
  return [
    ...new Set(
      each.flatMap((place) =>
        place
          .split(BETWEEN_PARTS)
          .filter((part) => !NUMBERED_AFTER.test(part))
          .flatMap(partsOf)
          .flatMap((part) => named(part) ?? [])
          .toSorted((one, other) => other.size - one.size)
          .slice(0, 1)
          .map(({ country }) => country),
      ),
    ),
  ];
};
