import { countryCodeOf } from '../bank/standing';
import { countryOfLetters } from './country-codes';
import { plain } from './fit';

/** Where a person is, in the parts a profile holds: any of them may be empty. */
export interface Place {
  city: string;
  region: string;
  country: string;
}

/** The US states and the capital by their two letters, as sites and resumes write them both ways. */
const STATES: Readonly<Record<string, string>> = Object.fromEntries(
  (
    'AL Alabama, AK Alaska, AZ Arizona, AR Arkansas, CA California, CO Colorado, CT Connecticut, ' +
    'DE Delaware, DC District of Columbia, FL Florida, GA Georgia, HI Hawaii, ID Idaho, ' +
    'IL Illinois, IN Indiana, IA Iowa, KS Kansas, KY Kentucky, LA Louisiana, ME Maine, ' +
    'MD Maryland, MA Massachusetts, MI Michigan, MN Minnesota, MS Mississippi, MO Missouri, ' +
    'MT Montana, NE Nebraska, NV Nevada, NH New Hampshire, NJ New Jersey, NM New Mexico, ' +
    'NY New York, NC North Carolina, ND North Dakota, OH Ohio, OK Oklahoma, OR Oregon, ' +
    'PA Pennsylvania, RI Rhode Island, SC South Carolina, SD South Dakota, TN Tennessee, ' +
    'TX Texas, UT Utah, VT Vermont, VA Virginia, WA Washington, WV West Virginia, ' +
    'WI Wisconsin, WY Wyoming'
  )
    .split(', ')
    .map((state) => [plain(state.slice(3)), plain(state.slice(0, 2))]),
);

/** A region as one word to compare: a US state's two letters for its name, else its plain words. */
const regionOf = (words: string) => STATES[plain(words)] ?? plain(words);

/** The country some words name, by its two letters: its name, or its two or three letters. */
const countryOf = (words: string) => countryOfLetters(words) ?? countryCodeOf(words);

/**
 * Whether the one part after a town is its country: it names one, or is three letters that are
 * one's; two letters only when they're the person's own country's, since two letters are a state
 * far more often ("Portland, ME" isn't in Montenegro).
 */
const readsAsCountry = (part: string, theirs: string | undefined) =>
  part.length === 2
    ? theirs !== undefined && countryOf(part) === theirs
    : countryOf(part) !== undefined;

/**
 * How well one of a site's places fits the person's, or nothing when it isn't theirs: another
 * town, or a region or a country that isn't the one they gave. A site writes a place as its town,
 * then a region or more, then its country, and may leave either out. With two parts or more
 * after the town the last is the country; one part alone is the country only when it reads as
 * one, and a region otherwise.
 */
function fitOf(place: Place, words: string): { says: number; unchecked: number } | undefined {
  const [town, ...rest] = words
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (town === undefined || plain(town) !== plain(place.city)) return undefined;
  const country = place.country.trim() === '' ? undefined : countryOf(place.country);
  const last = rest.at(-1) ?? '';
  const lastIsCountry = rest.length >= 2 || (last !== '' && readsAsCountry(last, country));
  const regions = lastIsCountry ? rest.slice(0, -1) : rest;
  let says = 0;
  let unchecked = 0;
  if (lastIsCountry) {
    if (country === undefined) unchecked += 1;
    else if (countryOf(last) !== country) return undefined;
    else says += 1;
  }
  if (regions.length > 0) {
    if (place.region.trim() === '') unchecked += regions.length;
    else if (!regions.some((region) => regionOf(region) === regionOf(place.region))) {
      return undefined;
    } else says += 1;
  }
  return { says, unchecked };
}

/**
 * Which of the places a site offers is the person's, by its place in the list, or none. Theirs
 * is the one in their town that says the most of what they gave (their region, their country),
 * and among those the one that adds the least they didn't. None when two fit as well, and none
 * when a place adds a region or a country and says nothing of theirs but the town: there are
 * many Portlands, and which one is the person's to say (SPEC 2.4).
 */
export function placeAmong(place: Place, options: readonly string[]): number | undefined {
  if (place.city.trim() === '') return undefined;
  const fits = options
    .map((words, index) => ({ index, fit: fitOf(place, words) }))
    .flatMap(({ index, fit }) => (fit === undefined ? [] : [{ index, ...fit }]))
    .filter(({ says, unchecked }) => says > 0 || unchecked === 0)
    .sort((one, other) => other.says - one.says || one.unchecked - other.unchecked);
  const [best, next] = fits;
  if (best === undefined) return undefined;
  const tied = next?.says === best.says && next.unchecked === best.unchecked;
  return tied ? undefined : best.index;
}
