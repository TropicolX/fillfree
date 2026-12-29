// Reads the world's towns into a folder's `gazetteer.json`, for the jobs whose boards say a town
// and no country, where it isn't one of the few in `towns.ts`. It has regions too, and countries in
// other languages.
//
// Run: pnpm jobs:towns <folder>
// They're GeoNames' (geonames.org), licensed under CC BY 4.0 and credited in the README: every
// town of 500 people or more. They're read once a week at most, and kept as they were where they
// can't be read, or where there are suddenly almost none.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { COUNTRY_CODES } from '../../src/bank/standing';
import { plain } from '../../src/engine/fit';
import { readZipEntry } from '../../src/resume/zip';
import { writeWhole } from './kept-files';
import { ask } from './registers';

const GEONAMES = 'https://download.geonames.org/export/dump/';
const TOWNS = `${GEONAMES}cities500.zip`;
/** What's in it: a line for each town, its columns between tabs. */
const FILE = 'cities500.txt';
const [NAME, NAME_IN_ASCII, OTHER_NAMES, COUNTRY, REGION, PEOPLE] = [1, 2, 3, 8, 10, 14];
/** A line for each region: its country's code and its own, "BR.18", then its name both ways. */
const REGIONS = `${GEONAMES}admin1CodesASCII.txt`;

/**
 * When they were read, and the names that mean each country, as `plain` writes them, with how many
 * people each counts for. A name that several countries' towns have, and that means none of them,
 * is among the shared ones.
 */
const Gazetteer = z.object({
  readAt: z.number(),
  names: z.record(z.string(), z.record(z.string(), z.number())),
  shared: z.array(z.string()).optional(),
});

/** What a name means: the country, and how many people it counts for. */
export interface Named {
  country: string;
  size: number;
}

const A_WEEK = 7 * 24 * 60 * 60 * 1000;
/** Fewer than this aren't the world's towns: the file has changed. */
const FEWEST = 100_000;

/**
 * How many times bigger than all other countries' towns of a name one country's have to be, for the
 * name alone to mean that one: "Worms" is Germany's, and "Cambridge" is no one's.
 */
const FAR_BIGGER = 10;

/**
 * A town this big is written of by its other names too: "Bad Homburg" for "Bad Homburg vor der
 * Höhe".
 */
const KNOWN_ELSEWHERE = 15_000;
/** What it counts for by one of them, as a part of its size: "Solna" isn't Slovakia's Žilina. */
const BY_ANOTHER_NAME = 1 / 20;
/** A name in the Latin alphabet, and no airport's code. */
const LATIN = /^\p{Lu}(?=.*\p{Ll})[\p{Script=Latin}\s'.-]{3,}$/u;

/**
 * Words for a part of somewhere. A name of these alone says nothing, though it's a region's or a
 * town's: "West", "Eastern Region", "Nord".
 */
const PART_OF = new Set(
  [
    'north, northern, northeast, northwest, south, southern, southeast, southwest, east, eastern',
    'west, western, central, center, centre, nord, sud, est, ouest, norte, sur, este, oeste, noord',
    'zuid, oost, norden, osten, westen, area, coast, department, district, division, island',
    'islands, province, region, sea, sector, shore, state, zone',
  ].flatMap((words) => words.split(', ')),
);

/** Towns' names that say something else of a place: "None", "Level 5", "Home" of "Home Office". */
const OTHER_WORDS = new Set(
  [
    'aeropuerto, airport, barn, beach, branch, bridge, cathedral, church, college, court, crescent',
    'driver, enterprise, fabrica, federal, hall, harbor, haus, hills, home, hospital',
    'industriegebiet, international, junction, level, market, mill, mobil, mobile, neo, none',
    'peninsula, piazza, point, raum, research, spring, springs, stock, stone, store, strand',
    'street, terrace, todo, torre, tower, university, viale, wing',
    // Areas of several countries, and parts of one whose region has another name at GeoNames.
    'america, atlantic, balkan, cee, cis, europa, levant, middle east, nacional, pacific, uki, vic',
    'acores, andalucia, banat, bohemia, corse, cumbria, franconia, kent, lombardia, lorraine',
    'marche, midlands, moravia, new england, normandie, surrey, tirol, westphalia, yorkshire',
  ].flatMap((names) => names.split(', ')),
);

/** The languages employers write a country's name in, beside English. */
const LANGUAGES = 'ca cs da de es et fi fr hr hu it lt lv nb nl pl pt ro sk sl sv tr'
  .split(' ')
  .map((language) => new Intl.DisplayNames(language, { type: 'region' }));

/** What a town counts for by each of its names, as `plain` writes them. */
function sizeByName(columns: readonly string[]): Map<string, number> {
  // One whose people aren't counted is a small one.
  const size = Math.max(Number(columns[PEOPLE]), 500);
  const others = size < KNOWN_ELSEWHERE ? [] : (columns[OTHER_NAMES] ?? '').split(',');
  return new Map([
    ...others
      .filter((name) => LATIN.test(name))
      .map((name) => [plain(name), size * BY_ANOTHER_NAME] as const),
    ...[columns[NAME], columns[NAME_IN_ASCII]].map((name) => [plain(name ?? ''), size] as const),
  ]);
}

/** A country's names in the other languages, as `plain` writes them. */
const namesOf = (country: string) =>
  new Set(LANGUAGES.map((names) => plain(names.of(country) ?? '')));

/** The towns in GeoNames' lines, each as its columns, of the countries the job board has. */
export const townsIn = (lines: string): string[][] =>
  lines
    .split('\n')
    .map((line) => line.split('\t'))
    .filter((columns) => COUNTRY_CODES.includes(columns[COUNTRY] ?? ''));

/** Each region's names in GeoNames' lines, by the code its towns have it by: "BR.18". */
export const regionsIn = (lines: string): Map<string, string[]> =>
  new Map(
    lines.split('\n').map((line) => {
      const [code = '', ...names] = line.split('\t', 3);
      return [code, names];
    }),
  );

/**
 * The names that mean one country, its regions or its towns, by its code, each with its size. And
 * the ones that mean none, as several countries have them.
 */
export function namesIn(
  towns: readonly string[][],
  regions: ReadonlyMap<string, readonly string[]>,
): Required<Omit<z.infer<typeof Gazetteer>, 'readAt'>> {
  const sizes = new Map<string, Map<string, number>>();
  const add = (name: string, country: string, size: number) => {
    if (name.length < 3 || OTHER_WORDS.has(name)) return;
    if (name.split(' ').every((word) => PART_OF.has(word))) return;
    const by = sizes.get(name) ?? new Map<string, number>();
    sizes.set(name, by.set(country, (by.get(country) ?? 0) + size));
  };
  /** How many people the towns of each country, and of each of its regions, have together. */
  const people = new Map<string, number>();
  for (const columns of towns) {
    const country = columns[COUNTRY] ?? '';
    for (const part of [country, `${country}.${columns[REGION] ?? ''}`]) {
      people.set(part, (people.get(part) ?? 0) + Number(columns[PEOPLE]));
    }
    for (const [name, size] of sizeByName(columns)) add(name, country, size);
  }
  // A region or a country is as big as its towns together: "Paraná" is Brazil's state, "Polen" is
  // Poland, and "Salvador" is Brazil's town.
  for (const [part, size] of people) {
    const [country = '', region] = part.split('.');
    if (region === undefined) {
      for (const name of namesOf(country)) add(name, country, size * BY_ANOTHER_NAME);
    } else {
      for (const name of new Set(regions.get(part)?.map(plain))) add(name, country, size);
    }
  }
  const names: Record<string, Record<string, number>> = {};
  const shared: string[] = [];
  for (const [name, by] of sizes) {
    const all = [...by.values()].reduce((sum, size) => sum + size, 0);
    const its = [...by].find(([, size]) => size >= FAR_BIGGER * (all - size));
    if (its === undefined) shared.push(name);
    else (names[its[0]] ??= {})[name] = its[1];
  }
  return { names, shared };
}

const at = (folder: string) => join(folder, 'gazetteer.json');

const readBack = (folder: string): z.infer<typeof Gazetteer> =>
  existsSync(at(folder))
    ? Gazetteer.parse(JSON.parse(readFileSync(at(folder), 'utf8')))
    : { readAt: 0, names: {} };

/** What's known of names, each alone and in full: nothing where a folder has no towns. */
export interface Towns {
  /** The country that a name means. */
  named: (name: string) => Named | undefined;
  /** Whether it's a place's, also where several countries have one: "Cambridge". */
  isTown: (name: string) => boolean;
}

/** The towns in a folder's. */
export function readTowns(folder: string): Towns {
  const { names, shared = [] } = readBack(folder);
  const named = new Map(
    Object.entries(names).flatMap(([country, its]) =>
      Object.entries(its).map(([name, size]): [string, Named] => [name, { country, size }]),
    ),
  );
  const ofSeveral = new Set(shared);
  return {
    named: (name) => named.get(plain(name)),
    isTown: (name) => named.has(plain(name)) || ofSeveral.has(plain(name)),
  };
}

/**
 * Reads the towns where they're a week old or more, or were read without the shared names, and says
 * how many there are.
 */
export async function refreshTowns(
  folder: string,
  say: (line: string) => void,
  { send = fetch, now = Date.now(), fewest = FEWEST } = {},
): Promise<void> {
  const { readAt, shared } = readBack(folder);
  if (shared !== undefined && now - readAt < A_WEEK) return;
  try {
    const zip = new Uint8Array(await (await ask(TOWNS, send)).arrayBuffer());
    const towns = townsIn(new TextDecoder().decode(await readZipEntry(zip, FILE)));
    if (towns.length < fewest) throw new Error(`only ${String(towns.length)} in it`);
    const names = namesIn(towns, regionsIn(await (await ask(REGIONS, send)).text()));
    writeWhole(at(folder), { readAt: now, ...names } satisfies z.infer<typeof Gazetteer>);
    say(`${String(towns.length)} towns`);
  } catch (error) {
    say(`The towns weren’t read: ${error instanceof Error ? error.message : 'unknown'}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder] = process.argv.slice(2);
  if (folder === undefined) {
    console.error('Which folder? It gets gazetteer.json.');
    process.exit(2);
  }
  await refreshTowns(folder, (line) => {
    console.log(line);
  });
}
