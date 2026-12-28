import { countryCodeOf } from '../../src/bank/standing';
import type { BoardJob, Region } from '../../src/job-board/job';
import { partNamed } from '../../src/job-board/places';

/*
 * Where a job can be done from, by a list of the countries it's open to. Some of these lists are all
 * the countries of a part of the world, by name, and a few are of the whole of it.
 */

/** The official names that aren't an everyday one with more after it, as `official` writes them. */
const OFFICIAL: Readonly<Record<string, string>> = {
  'brunei darussalam': 'BN',
  'cabo verde': 'CV',
  congo: 'CG',
  'congo, democratic republic of': 'CD',
  'holy see': 'VA',
  "korea, democratic people's republic of": 'KP',
  'korea, republic of': 'KR',
  "lao people's democratic republic": 'LA',
  'russian federation': 'RU',
  'st. helena, ascension & tristan da cunha': 'SH',
  'syrian arab republic': 'SY',
  'viet nam': 'VN',
  'virgin islands, british': 'VG',
  'virgin islands, u.s.': 'VI',
};
/** A name the one way, of the few that lists have: "Congo (Democratic Republic of the)". */
const official = (name: string) =>
  name
    .toLowerCase()
    .replaceAll('’', "'")
    .replace(/ ?\(([^()]*)\)/, ', $1')
    .replace(/\bthe /, '')
    .replace(/ the$/, '')
    .replace(/^saint /, 'st. ')
    .replaceAll(' and ', ' & ');

/** A country's code from its name in such a list: "Bolivia (Plurinational State of)" is Bolivia. */
export function countryNamed(name: string): string | undefined {
  const whole = official(name);
  const [short = ''] = whole.split(',');
  return countryCodeOf(name) ?? OFFICIAL[whole] ?? OFFICIAL[short] ?? countryCodeOf(short);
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
/** Those that, with North America, are the whole world. */
const WORLD = ['europe', 'africa', 'latam', 'apac'] as const;
/** The countries a list for a part may leave out: it's still the part's. */
const SPARED = new Set(['GF', 'IS', 'LI', 'NO', 'RU', 'SJ', 'TR', 'XK']);
/** The most places a job names: past it, a list of countries says how many there are. */
const NAMED = 6;

/**
 * Where a job can be done from, by the countries it's open to: many are a list for a part of the
 * world, and said as that part, so the job isn't in the file of every country there.
 */
export function openTo(
  names: readonly string[],
): Pick<BoardJob, 'countries' | 'regions' | 'places'> {
  if (names.length === 0) return { countries: [], regions: ['anywhere'], places: ['Anywhere'] };
  const named = new Map(
    names.flatMap((name) => {
      const code = countryNamed(name);
      return code === undefined ? [] : [[code, name] as const];
    }),
  );
  const isWhole = (part: string) =>
    [...(partNamed(part) ?? [])].every((code) => named.has(code) || SPARED.has(code));
  if (named.has('US') && named.has('CA') && WORLD.every(isWhole)) return openTo([]);

  const left = new Map(named);
  const parts = PARTS.filter(([part]) => {
    const its = [...(partNamed(part) ?? [])];
    if (!isWhole(part) || !its.some((code) => left.has(code))) return false;
    for (const code of its) left.delete(code);
    return true;
  });
  const said = parts.map(([, name]) => name);
  const countries = [...left.values()];
  const more = `${String(countries.length)} ${said.length > 0 ? 'more ' : ''}countries`;
  return {
    countries: [...left.keys()],
    regions: parts.map(([part]) => part),
    places: said.length + countries.length <= NAMED ? [...said, ...countries] : [...said, more],
  };
}
