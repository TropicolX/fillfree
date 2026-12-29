import { COUNTRY_CODES, countryCodeOf } from '../../src/bank/standing';
import type { BoardJob, Region } from '../../src/job-board/job';
import { partNamed } from '../../src/job-board/places';

/*
 * Where a job can be done from, by a list of the countries it's open to. Some of these lists are all
 * the countries of a part of the world, by name, and a few are of the whole of it.
 */

/** The names `countryCodeOf` doesn't have, official ones and older ones, as `oneWay` writes them. */
const OTHERS: Readonly<Record<string, string>> = {
  'bonaire, saint eustatius & saba': 'BQ',
  'bonaire, sint eustatius & saba': 'BQ',
  'brunei darussalam': 'BN',
  burma: 'MM',
  'cabo verde': 'CV',
  'china, hong kong sar': 'HK',
  'china, hong kong special administrative region': 'HK',
  'china, macao sar': 'MO',
  'china, macao special administrative region': 'MO',
  'china, republic of': 'TW',
  'cocos, keeling islands': 'CC',
  congo: 'CG',
  'congo, brazzaville': 'CG',
  'congo, democratic republic': 'CD',
  'congo, democratic republic of': 'CD',
  'congo, kinshasa': 'CD',
  'dr congo': 'CD',
  'east timor': 'TL',
  'faeroe islands': 'FO',
  'falkland islands, malvinas': 'FK',
  'guinea bissau': 'GW',
  'heard island & mcdonald islands': 'HM',
  'holy see': 'VA',
  'holy see, vatican city state': 'VA',
  'hong kong sar': 'HK',
  hongkong: 'HK',
  "korea, democratic people's republic of": 'KP',
  'korea, north': 'KP',
  'korea, republic of': 'KR',
  'korea, south': 'KR',
  'lao pdr': 'LA',
  "lao people's democratic republic": 'LA',
  'libyan arab jamahiriya': 'LY',
  'macao sar': 'MO',
  macau: 'MO',
  macedonia: 'MK',
  'macedonia, fyrom': 'MK',
  'occupied palestinian territory': 'PS',
  'palestine, state of': 'PS',
  'palestinian territory, occupied': 'PS',
  'russian federation': 'RU',
  'sint maarten, dutch part': 'SX',
  'st. helena, ascension & tristan da cunha': 'SH',
  'st. martin, french part': 'MF',
  'state of palestine': 'PS',
  svalbard: 'SJ',
  'svalbard & jan mayen islands': 'SJ',
  swaziland: 'SZ',
  'syrian arab republic': 'SY',
  'timor-leste, east timor': 'TL',
  'u.s. virgin islands': 'VI',
  'united kingdom of great britain & northern ireland': 'GB',
  'united states virgin islands': 'VI',
  'us virgin islands': 'VI',
  vatican: 'VA',
  'vatican city state': 'VA',
  'viet nam': 'VN',
  'virgin islands, british': 'VG',
  'virgin islands, u.s.': 'VI',
  'virgin islands, us': 'VI',
  'wallis & futuna islands': 'WF',
};
/** What a country calls itself. Not "State of" alone, as Georgia and Mexico are states' names too. */
const TITLE = String.raw`(?:[^ ,]+ )*republic|kingdom|plurinational state|federated states`;
const TITLED = new RegExp(`^(${TITLE}) of (.+)$`);
/** What can follow a name and not change whose it is: "Taiwan, Province of China" is Taiwan. */
const SHORT = new RegExp(
  `^([^,]+),(?: (?:${TITLE}) of| (?:province of )?(?:people's )?(?:republic of )?china)?$`,
);
/**
 * A country's name in the one of the ways lists have it that says it first: "Congo (the Democratic
 * Republic of the)" and "Democratic Republic of the Congo" are "congo, democratic republic of".
 */
const oneWay = (name: string) =>
  name
    .toLowerCase()
    .replaceAll('’', "'")
    .replace(/\bthe\b|\*$/g, '')
    .replace(/ ?\(\)/, '')
    .replace(/ ?[([]([^()[\]]*)[)\]]/, ', $1')
    .replace(/ {2,}/g, ' ')
    .replace(/^ | $/g, '')
    .replace(TITLED, '$2, $1 of')
    .replace(/^(?:saint|st) /, 'st. ')
    .replaceAll(' and ', ' & ');

/** A country's code from its name in such a list: "Bolivia (Plurinational State of)" is Bolivia. */
export function countryNamed(name: string): string | undefined {
  const whole = oneWay(name);
  const known = (one: string) => (Object.hasOwn(OTHERS, one) ? OTHERS[one] : countryCodeOf(one));
  // Anything else after a comma can be the country itself: "China, Hong Kong", "Lebanon, US".
  const [, short = ''] = SHORT.exec(whole) ?? [];
  return countryCodeOf(name) ?? known(whole) ?? known(short);
}

/** The parts of the world a list can make up, each before the ones it takes in. */
const PARTS = [
  ['emea', 'EMEA'],
  ['europe', 'Europe'],
  ['EU', 'EU'],
  ['africa', 'Africa'],
  ['latam', 'Latin America'],
  ['apac', 'Asia-Pacific'],
] as const satisfies readonly (readonly [Region, string])[];
/** The countries a list for a part may leave out: it's still the part's. */
const SPARED = new Set(['GF', 'IS', 'LI', 'NO', 'RU', 'SJ', 'TR', 'XK']);
/** All that a list of the whole world may: Sark and Kosovo, which few have, and the empty ones. */
const SELDOM = new Set(['BV', 'CQ', 'GS', 'HM', 'IO', 'TF', 'XK']);
/** The most places a job names: past it, a list of countries says how many there are. */
const NAMED = 6;

type OpenTo = Pick<BoardJob, 'countries' | 'regions' | 'places'>;
export const ANYWHERE: OpenTo = { countries: [], regions: ['anywhere'], places: ['Anywhere'] };

/** The countries a list names, by their codes, each as it names it. */
export const countriesIn = (names: readonly string[]): Map<string, string> =>
  new Map(
    names.flatMap((name) => {
      const code = countryNamed(name);
      return code === undefined ? [] : [[code, name] as const];
    }),
  );

/**
 * Where a job can be done from, by the countries it's open to, each with its name: many are a list
 * for a part of the world, and said as that part, so the job isn't in the file of every country
 * there. It's open to anywhere only with them all, as a list can leave out just a few on purpose.
 */
export function openTo(countries: ReadonlyMap<string, string>): OpenTo {
  const hasAll = (codes: Iterable<string>, but: ReadonlySet<string>) =>
    [...codes].every((code) => countries.has(code) || but.has(code));
  if (hasAll(COUNTRY_CODES, SELDOM)) return ANYWHERE;

  const left = new Map(countries);
  const parts = PARTS.filter(([part]) => {
    const its = [...(partNamed(part) ?? [])];
    if (!hasAll(its, SPARED) || !its.some((code) => left.has(code))) return false;
    for (const code of its) left.delete(code);
    return true;
  });
  const said = parts.map(([, name]) => name);
  const more = `${String(left.size)} ${said.length > 0 ? 'more ' : ''}countries`;
  return {
    countries: [...left.keys()],
    regions: parts.map(([part]) => part),
    places: said.length + left.size <= NAMED ? [...said, ...left.values()] : [...said, more],
  };
}
