import { z } from 'zod';
import type { Region, Where } from './job';
import { regionNamed } from './regions';

/*
 * The job board's files, one for each place its jobs are in: a country by its code, a part of the
 * world by its name (`Region`), or nowhere said. A job in several is in the file of each, so
 * someone who chooses a country has all of its jobs from one file. One more has every job once, for
 * someone who'd work anywhere: the others together have a job in several places several times over.
 */

/** The place of the jobs whose employer says nowhere they are. */
export const NOWHERE_SAID = 'unsaid';

/** The file with every job. */
export const EVERYWHERE = 'everywhere';

/** What a place left out of everywhere is kept as, beside it: "but:DE". */
export const LEFT_OUT = /^but:([A-Z]{2}|unsaid)$/;

/** Everywhere, less the places left out of it, if any. */
export const everywhereBut = (out: readonly string[]): string[] => [
  EVERYWHERE,
  ...out.map((place) => `but:${place}`),
];

/** The places left out of everywhere, among the ones chosen. */
export const leftOutOf = (chosen: readonly string[]): string[] =>
  chosen.flatMap((place) => LEFT_OUT.exec(place)?.[1] ?? []);

/** The places a job names. */
type Named = Pick<Where, 'countries' | 'regions'>;

/**
 * Whether a job is only in places left out: one in two countries is still in the other, and one
 * open to a wider part of the world is in that, which can't be left out.
 */
export const isLeftOut = (where: Named, out: ReadonlySet<string>): boolean =>
  placesOf(where).every((place) => out.has(place));

/** The places whose files a job is in, beside the one with every job. */
export function placesOf({ countries, regions }: Named): string[] {
  const places = [...countries, ...regions];
  return places.length === 0 ? [NOWHERE_SAID] : places;
}

/**
 * The countries each part of the world takes in, by their codes. "Anywhere" is all of them. The EU is
 * the EEA with it, as the collector reads a job open to either as the EU's.
 */
const EU =
  'AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IS IT LI LT LU LV MT NL NO PL PT RO SE SI SK';
const EUROPE = `${EU} AD AL AX BA BY CH FO GB GG GI IM JE MC MD ME MK RS RU SJ SM TR UA VA XK`;
const AFRICA =
  'AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EG EH ER ET GA GH GM GN GQ GW KE KM LR LS LY MA MG ML ' +
  'MR MU MW MZ NA NE NG RE RW SC SD SH SL SN SO SS ST SZ TD TG TN TZ UG YT ZA ZM ZW';
const MIDDLE_EAST = 'AE BH IL IQ IR JO KW LB OM PS QA SA SY YE';
const SOUTH_AMERICA = 'AR BO BR CL CO EC GF GY PE PY SR UY VE';
const LATAM = `${SOUTH_AMERICA} BZ CR CU DO GT HN HT MX NI PA PR SV`;
const ASIA = 'BD BN BT CN HK ID IN JP KH KR LA LK MM MN MO MV MY NP PH PK SG TH TL TW VN';
const OCEANIA = 'AU FJ GU KI NC NZ PF PG PW SB TO VU WS';
const TAKES_IN: Readonly<Record<Exclude<Region, 'anywhere'>, ReadonlySet<string>>> = {
  EU: new Set(EU.split(' ')),
  europe: new Set(EUROPE.split(' ')),
  emea: new Set(`${EUROPE} ${AFRICA} ${MIDDLE_EAST}`.split(' ')),
  africa: new Set(AFRICA.split(' ')),
  latam: new Set(LATAM.split(' ')),
  apac: new Set(`${ASIA} ${OCEANIA}`.split(' ')),
};

/** Parts no job is kept by, by the name someone asks for one: Australia is in APAC, but not Asia. */
const ALSO_NAMED: Readonly<Record<string, ReadonlySet<string>>> = {
  asia: new Set(ASIA.split(' ')),
  oceania: new Set(OCEANIA.split(' ')),
  'south america': new Set(SOUTH_AMERICA.split(' ')),
  americas: new Set(`US CA ${LATAM}`.split(' ')),
  'middle east': new Set(MIDDLE_EAST.split(' ')),
};

/** Whether a part of the world has a country in it. */
export const takesIn = (region: Region, country: string): boolean =>
  region === 'anywhere' || TAKES_IN[region].has(country);

/**
 * The countries of a part of the world, by its name: none for anywhere, which is no one part of it,
 * and nothing for any other words.
 */
export function partNamed(name: string): ReadonlySet<string> | undefined {
  const plain = name.toLowerCase();
  if (Object.hasOwn(ALSO_NAMED, plain)) return ALSO_NAMED[plain];
  const region = plain === 'anywhere' ? plain : regionNamed(plain);
  if (region === undefined) return undefined;
  return region === 'anywhere' ? new Set() : TAKES_IN[region];
}

/**
 * The places whose files someone who'd work in these ones has: theirs, and each part of the world
 * that takes in one of their countries, whose jobs name no country and are open to it.
 */
export function placesFor(chosen: readonly string[]): string[] {
  if (chosen.includes(EVERYWHERE)) return [EVERYWHERE];
  const countries = chosen.filter((place) => place !== NOWHERE_SAID);
  if (countries.length === 0) return [...chosen];
  const wider = (Object.keys(TAKES_IN) as (keyof typeof TAKES_IN)[]).filter((region) =>
    countries.some((country) => TAKES_IN[region].has(country)),
  );
  return [...chosen, ...wider, 'anywhere' satisfies Region];
}

/** How many jobs the board has in all, and in each place, one in several counted in each. */
export interface JobsByPlace {
  jobs: number;
  places: Readonly<Record<string, number>>;
}

/** What there is to fetch: the one file whose name stays the same. */
export const BoardIndex = z.object({
  /** When these were written, in milliseconds. */
  at: z.number(),
  /** How many jobs there are, one in several places counted once. */
  jobs: z.number(),
  places: z.record(
    z.string(),
    z.object({
      /** How many jobs it has. */
      jobs: z.number(),
      /** The name of its file, and of the one with its changes since, where there are any. */
      file: z.string(),
      changes: z.string().optional(),
    }),
  ),
});
export type BoardIndex = z.infer<typeof BoardIndex>;
