// Reads the world's towns into a folder's `gazetteer.json`, for the jobs whose boards say a town
// and no country, where it isn't one of the few in `towns.ts`, or a country in another language.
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
import { writeWhole } from './known';
import { ask } from './registers';

const TOWNS = 'https://download.geonames.org/export/dump/cities500.zip';
/** What's in it: a line for each town, its columns between tabs. */
const FILE = 'cities500.txt';
const [NAME, NAME_IN_ASCII, OTHER_NAMES, COUNTRY, PEOPLE] = [1, 2, 3, 8, 14];

/** When they were read, and the names each country's towns have, as `plain` writes them. */
const Gazetteer = z.object({
  readAt: z.number(),
  names: z.record(z.string(), z.array(z.string())),
});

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

/** Towns' names that say something else of a place: "North", "None", "Home" of "Home Office". */
const OTHER_WORDS = new Set(
  [
    'north, north east, northwest, norden, west, oost, osten, este, sur, airport, branch',
    'center, centre, college, driver, fabrica, federal, hall, harbor, home, hospital',
    'international, island, market, mobil, mobile, neo, none, raum, sector, stone, store',
    'street, todo, tower, university, zone',
    // Areas of several countries, and parts of one that are written of without it.
    'america, atlantic, cee, central america, cis, europa, lac, levant, middle east, pacific',
    'uki, acores, andalucia, andalusia, aragon, asturias, attica, banat, bohemia, bourgogne',
    'campania, cantabria, corse, corsica, crete, cumbria, flanders, franconia, goa, hesse',
    'istria, jura, kent, leinster, limburg, lombardia, lorraine, marche, midlands, moravia',
    'new england, normandie, piedmont, surrey, ticino, tirol, tuscany, vic, westphalia',
    'yorkshire',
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

/** The names that mean one country, or its towns, by its code. */
export function namesIn(towns: readonly string[][]): Record<string, string[]> {
  const sizes = new Map<string, Map<string, number>>();
  const add = (name: string, country: string, size: number) => {
    if (name.length < 3 || OTHER_WORDS.has(name)) return;
    const by = sizes.get(name) ?? new Map<string, number>();
    sizes.set(name, by.set(country, (by.get(country) ?? 0) + size));
  };
  const people = new Map<string, number>();
  for (const columns of towns) {
    const country = columns[COUNTRY] ?? '';
    people.set(country, (people.get(country) ?? 0) + Number(columns[PEOPLE]));
    for (const [name, size] of sizeByName(columns)) add(name, country, size);
  }
  // A country is as big as its towns together: "Polen" is Poland, and "Salvador" Brazil's town.
  for (const [country, size] of people) {
    for (const name of namesOf(country)) add(name, country, size * BY_ANOTHER_NAME);
  }
  const names: Record<string, string[]> = {};
  for (const [name, by] of sizes) {
    const all = [...by.values()].reduce((sum, size) => sum + size, 0);
    for (const [country, size] of by) {
      if (size >= FAR_BIGGER * (all - size)) (names[country] ??= []).push(name);
    }
  }
  return names;
}

const at = (folder: string) => join(folder, 'gazetteer.json');

const readBack = (folder: string) =>
  existsSync(at(folder))
    ? Gazetteer.parse(JSON.parse(readFileSync(at(folder), 'utf8')))
    : { readAt: 0, names: {} };

/** The country of a town by its name alone and in full, from a folder's: none where it has none. */
export function readTowns(folder: string): (town: string) => string | undefined {
  const { names } = readBack(folder);
  const country = new Map(
    Object.entries(names).flatMap(([code, towns]) => towns.map((town) => [town, code] as const)),
  );
  return (town) => country.get(plain(town));
}

/** Reads the towns where they're a week old or more, and says how many there are. */
export async function refreshTowns(
  folder: string,
  say: (line: string) => void,
  { send = fetch, now = Date.now(), fewest = FEWEST } = {},
): Promise<void> {
  if (now - readBack(folder).readAt < A_WEEK) return;
  try {
    const zip = new Uint8Array(await (await ask(TOWNS, send)).arrayBuffer());
    const lines = new TextDecoder().decode(await readZipEntry(zip, FILE));
    const towns = townsIn(lines);
    if (towns.length < fewest) throw new Error(`only ${String(towns.length)} in it`);
    const read: z.infer<typeof Gazetteer> = { readAt: now, names: namesIn(towns) };
    writeWhole(at(folder), read);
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
