import type { Region } from './job';

/** The words for each part of the world a place can name in place of a country: "Remote, EMEA". */
const REGIONS: readonly (readonly [RegExp, Region])[] = [
  [/\bEU\b|\beuropean (union|economic area)\b/i, 'EU'],
  [/\beurope(an)?\b(?! (union|economic))/i, 'europe'],
  [/\bemea\b/i, 'emea'],
  [/\b(apac|apj|asia([- ]pacific)?)\b/i, 'apac'],
  [/\b(latam|latin america|south america)\b/i, 'latam'],
  [/\b(?<!south )africa\b/i, 'africa'],
  [/\b(worldwide|global(ly)?)\b/i, 'anywhere'],
];

/** The smaller ones, said country by country. */
const GROUPS: readonly (readonly [RegExp, readonly string[]])[] = [
  [/\bdach\b/i, ['DE', 'AT', 'CH']],
  [/\b(nordics?|scandinavia)\b/i, ['SE', 'NO', 'DK', 'FI']],
  [/\bbenelux\b/i, ['BE', 'NL', 'LU']],
  [/\bbaltics?\b/i, ['EE', 'LV', 'LT']],
  [/\banz\b/i, ['AU', 'NZ']],
  [/\bnorth america\b|\bamericas\b/i, ['US', 'CA']],
];

/** What the words say, of what each pattern says. */
const all = <T>(patterns: readonly (readonly [RegExp, T])[], words: string): T[] =>
  patterns.flatMap(([pattern, says]) => (pattern.test(words) ? [says] : []));

/** The parts of the world a place names. */
export const regionsIn = (place: string): Region[] => all(REGIONS, place);

/** The countries of the smaller parts of the world a place names. */
export const groupsIn = (place: string): string[] => all(GROUPS, place).flat();

/** What the words are the whole name of, "the" aside, of what each pattern says. */
const whole = <T>(patterns: readonly (readonly [RegExp, T])[], words: string): T | undefined => {
  const name = words.replace(/^the /i, '');
  return patterns.find(([pattern]) => pattern.exec(name)?.[0].length === name.length)?.[1];
};

/** The part of the world a name is, by itself or by its countries; nothing for any other words. */
export const partOfTheWorld = (name: string): Region | readonly string[] | undefined =>
  (/^anywhere$/i.test(name) ? 'anywhere' : undefined) ?? whole(REGIONS, name) ?? whole(GROUPS, name);
