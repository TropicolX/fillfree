import type { Region } from './job';

/** The words for each part of the world a place can name in place of a country: "Remote, EMEA". */
const NAMED: readonly (readonly [RegExp, Region])[] = [
  [/\bEU\b|\beuropean (union|economic area)\b/i, 'EU'],
  [/\beurope(an)?\b(?! (union|economic))/i, 'europe'],
  [/\bemea\b/i, 'emea'],
  [/\b(apac|apj|asia([- ]pacific)?)\b/i, 'apac'],
  [/\b(latam|latin america|south america)\b/i, 'latam'],
  [/\b(?<!south )africa\b/i, 'africa'],
  [/\b(worldwide|global(ly)?)\b/i, 'anywhere'],
];

/** The parts of the world a place names. */
export const regionsIn = (place: string): Region[] =>
  NAMED.flatMap(([pattern, region]) => (pattern.test(place) ? [region] : []));
