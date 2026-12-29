import { countryCodeOf } from './standing';

/*
 * The states, provinces and territories a resume writes after a town in place of a country
 * ("Portland, OR", "Toronto, Ontario", "Sydney, NSW"), with the country each is in, so step 5 can
 * suggest the country on the resume (SPEC 4.1, step 5). Only the United States, Canada and
 * Australia: their resumes write a place so.
 */

const STATES: Readonly<Record<string, readonly (readonly [code: string, name: string])[]>> = {
  US: [
    ['AL', 'Alabama'],
    ['AK', 'Alaska'],
    ['AZ', 'Arizona'],
    ['AR', 'Arkansas'],
    ['CA', 'California'],
    ['CO', 'Colorado'],
    ['CT', 'Connecticut'],
    ['DE', 'Delaware'],
    ['DC', 'District of Columbia'],
    ['FL', 'Florida'],
    ['GA', 'Georgia'],
    ['HI', 'Hawaii'],
    ['ID', 'Idaho'],
    ['IL', 'Illinois'],
    ['IN', 'Indiana'],
    ['IA', 'Iowa'],
    ['KS', 'Kansas'],
    ['KY', 'Kentucky'],
    ['LA', 'Louisiana'],
    ['ME', 'Maine'],
    ['MD', 'Maryland'],
    ['MA', 'Massachusetts'],
    ['MI', 'Michigan'],
    ['MN', 'Minnesota'],
    ['MS', 'Mississippi'],
    ['MO', 'Missouri'],
    ['MT', 'Montana'],
    ['NE', 'Nebraska'],
    ['NV', 'Nevada'],
    ['NH', 'New Hampshire'],
    ['NJ', 'New Jersey'],
    ['NM', 'New Mexico'],
    ['NY', 'New York'],
    ['NC', 'North Carolina'],
    ['ND', 'North Dakota'],
    ['OH', 'Ohio'],
    ['OK', 'Oklahoma'],
    ['OR', 'Oregon'],
    ['PA', 'Pennsylvania'],
    ['RI', 'Rhode Island'],
    ['SC', 'South Carolina'],
    ['SD', 'South Dakota'],
    ['TN', 'Tennessee'],
    ['TX', 'Texas'],
    ['UT', 'Utah'],
    ['VT', 'Vermont'],
    ['VA', 'Virginia'],
    ['WA', 'Washington'],
    ['WV', 'West Virginia'],
    ['WI', 'Wisconsin'],
    ['WY', 'Wyoming'],
  ],
  CA: [
    ['AB', 'Alberta'],
    ['BC', 'British Columbia'],
    ['MB', 'Manitoba'],
    ['NB', 'New Brunswick'],
    ['NL', 'Newfoundland and Labrador'],
    ['NS', 'Nova Scotia'],
    ['NT', 'Northwest Territories'],
    ['NU', 'Nunavut'],
    ['ON', 'Ontario'],
    ['PE', 'Prince Edward Island'],
    ['QC', 'Quebec'],
    ['SK', 'Saskatchewan'],
    ['YT', 'Yukon'],
  ],
  AU: [
    ['ACT', 'Australian Capital Territory'],
    ['NSW', 'New South Wales'],
    ['NT', 'Northern Territory'],
    ['QLD', 'Queensland'],
    ['SA', 'South Australia'],
    ['TAS', 'Tasmania'],
    ['VIC', 'Victoria'],
    ['WA', 'Western Australia'],
  ],
};

/** The countries each code could be in ("WA": the US and Australia), and each name's. */
const BY_CODE = new Map<string, readonly State[]>();
const BY_NAME = new Map<string, State>();
for (const [country, states] of Object.entries(STATES)) {
  for (const [code, name] of states) {
    const state = { country, code };
    BY_CODE.set(code, [...(BY_CODE.get(code) ?? []), state]);
    BY_NAME.set(name.toLowerCase(), state);
  }
}

/**
 * The countries a phone's calling code says, of these three: +1 is the US and Canada, +61
 * Australia, any other code none of them. Nothing when the number has no calling code.
 */
function callingCountries(phone: string): readonly string[] | undefined {
  const digits = /^\s*\(?\+\s*(\d+)/.exec(phone)?.[1];
  if (digits === undefined) return undefined;
  if (digits.startsWith('1')) return ['US', 'CA'];
  return digits.startsWith('61') ? ['AU'] : [];
}

/** Whether a code is a country's own too ("CA" is Canada, "DE" Germany, "IN" India). */
const isCountryCode = (code: string) =>
  /^[A-Z]{2}$/.test(code) && new Intl.DisplayNames('en', { type: 'region' }).of(code) !== code;

/** A state, province or territory, by its code: "WA" is one of the US and one of Australia. */
export interface State {
  country: string;
  code: string;
}

/**
 * The states, provinces and territories of the US, Canada and Australia that words name, by their
 * name ("Georgia", "Western Australia") or their code in capitals ("PA", "N.S.W."), as a place writes
 * one after a town. Some names and codes are a country's too ("Georgia", "DE").
 */
export function statesNamed(words: string): readonly State[] {
  const named = BY_NAME.get(words.trim().toLowerCase());
  return named === undefined ? (BY_CODE.get(words.trim().replace(/\./g, '')) ?? []) : [named];
}

/** A state's name, by its country and its code. */
export const stateName = ({ country, code }: State): string =>
  STATES[country]?.find(([its]) => its === code)?.[1] ?? code;

/** Whether words name a state, province or territory. */
export const namesState = (words: string): boolean => statesNamed(words).length > 0;

/**
 * The country a state, province or territory is in, written as a resume writes it after a town:
 * its name ("Oregon") or its code in capitals ("OR", "N.S.W."). Where it could be in two
 * countries, the phone's calling code decides, and without one it's no country: "WA" is Washington
 * or Western Australia, a name like "Georgia" is a country too, and a code like "DE" or "IN" can
 * be Germany or India as well as a state. A phone in another country makes it none.
 */
export function countryOfState(state: string, phone = ''): string | undefined {
  const written = state.trim();
  const calling = callingCountries(phone);
  // A phone in another country makes it none, for a name as for a code.
  const agrees = (country: string) => calling === undefined || calling.includes(country);
  const named = BY_NAME.get(written.toLowerCase())?.country;
  if (named !== undefined) {
    return countryCodeOf(written) === undefined && agrees(named) ? named : undefined;
  }
  const code = written.replace(/\./g, '');
  const countries = (BY_CODE.get(code) ?? []).map(({ country }) => country).filter(agrees);
  if (countries.length !== 1) return undefined;
  return calling === undefined && isCountryCode(code) ? undefined : countries[0];
}
