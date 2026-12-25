import { countryCodeOf } from '../bank/standing';
import type { Field } from '../page/snapshot/fields';
import { fit, OPTION_KINDS, plain, type Fit } from './fit';

/*
 * A school by its name, as a form's list may write it: "Northbay Institute of Technology (NIT)"
 * for the resume's "Northbay Institute of Technology". A list has the schools its site knows, so
 * one it doesn't is answered with its "Other", but only where the list has been searched for it and
 * shows nothing it could be. Anything in between is the person's to pick.
 */

/** Words that name no school: joining words, which lists put in or leave out. */
const JOINING = new Set(
  'the of at in and for de do da dos das du des der di del della la le et y e zu'.split(' '),
);
/** What a school calls itself. Two that call themselves differently aren't the same one. */
const KINDS = new Set([
  'university',
  'college',
  'institute',
  'school',
  'academy',
  'polytechnic',
  'hochschule',
]);
/** The same word cut short, or in another language: a list may have a school under its own name. */
const SAME_WORD: Readonly<Record<string, string>> = Object.fromEntries(
  [
    'university univ uni universidad universidade universita universitat universite universiteit universitet',
    'institute inst institut instituto instituut istituto',
    'polytechnic politecnico politecnica polytechnique politechnika',
    'technical technische tecnica tecnico technique',
  ].flatMap((line) => {
    const [word = '', ...others] = line.split(' ');
    return others.map((other) => [other, word]);
  }),
);
/** A city by its name in English, and as its schools write it. */
const CITIES: Readonly<Record<string, string>> = {
  munich: 'München',
  cologne: 'Köln',
  vienna: 'Wien',
  milan: 'Milano',
  rome: 'Roma',
  turin: 'Torino',
  florence: 'Firenze',
  naples: 'Napoli',
  prague: 'Praha',
  lisbon: 'Lisboa',
  copenhagen: 'København',
  gothenburg: 'Göteborg',
  geneva: 'Genève',
  brussels: 'Bruxelles',
  warsaw: 'Warszawa',
  seville: 'Sevilla',
  krakow: 'Kraków',
  malmo: 'Malmö',
  montreal: 'Montréal',
  quebec: 'Québec',
  zurich: 'Zürich',
};
/** Words many schools have in their names, which tell none from another. */
const COMMON = new Set([
  ...KINDS,
  'state',
  'national',
  'international',
  'federal',
  'central',
  'american',
  'technical',
  'technological',
  'technology',
  'science',
  'sciences',
  'applied',
  'arts',
]);

/**
 * A name's words as names are compared: "Univ. of Saltmarsh" and "Universität Saltmarsh" are
 * "university saltmarsh".
 */
const wordsOf = (name: string): string[] =>
  plain(name.replace(/[’']/g, ''))
    .split(' ')
    .filter((word) => word !== '' && !JOINING.has(word))
    .map((word) => SAME_WORD[word] ?? plain(CITIES[word] ?? word));

/** Letters that stand for a name: "NIT", "N.I.T.", "UnS". Mostly capitals, in a word of its own. */
function isShort(word: string): boolean {
  const letters = word.replace(/[^\p{L}]/gu, '');
  const capitals = letters.replace(/[^\p{Lu}]/gu, '');
  return letters.length <= 8 && capitals.length > 1 && capitals.length * 2 > letters.length;
}

/** Whether a name is only such letters, or has some, as "NIT" and "US Fjordside" do. */
function hasShort(name: string): boolean {
  const words = name.split(/\s+/).filter(Boolean);
  // Set all in capitals, a name's small words look like letters: "UNIVERSITY OF SALTMARSH".
  return (words.length < 3 || name !== name.toUpperCase()) && words.some(isShort);
}

/** Without the country at its end: "University of Saltmarsh, Sweden". */
function withoutCountry(name: string): string {
  const at = name.lastIndexOf(',');
  return at !== -1 && countryCodeOf(name.slice(at + 1).trim()) !== undefined
    ? name.slice(0, at)
    : name;
}

/**
 * The names a school is written under: its own, less the letters or the second name in brackets
 * after it, and that second name. What else is in brackets ("(Northbay)") tells it from others of the
 * name, and stays.
 */
function namesOf(written: string): string[] {
  const name = withoutCountry(written.trim());
  const bracket = /\(([^()]+)\)/.exec(name);
  const inside = bracket?.[1]?.trim() ?? '';
  const second = wordsOf(inside).some((word) => KINDS.has(word));
  if (bracket === null || !(second || hasShort(inside) || countryCodeOf(inside) !== undefined)) {
    return [name];
  }
  const own = withoutCountry(
    name
      .replace(bracket[0], '')
      .replace(/\s+(,|$)/g, '$1')
      .replace(/\s+/g, ' '),
  );
  return second ? [own, inside] : [own];
}

const asOne = (name: string) => wordsOf(name).join(' ');

/**
 * Which of a list's choices is the school, by its place among them: the same name, however each
 * writes it. Nothing where none is, or more than one.
 */
export function schoolAmong(choices: readonly string[], school: string): number | undefined {
  const wanted = new Set(namesOf(school).map(asOne));
  const same = choices.flatMap((choice, at) =>
    plain(choice) === plain(school) || namesOf(choice).some((name) => wanted.has(asOne(name)))
      ? [at]
      : [],
  );
  const exact = same.filter((at) => plain(choices[at] ?? '') === plain(school));
  const [only, ...more] = exact.length > 0 ? exact : same;
  return more.length === 0 ? only : undefined;
}

/** The words of a name that tell it from others, or all of them where every one is common. */
function tellingWords(name: string): string[] {
  const words = wordsOf(name);
  const telling = words.filter((word) => !COMMON.has(word));
  return telling.length > 0 ? telling : words;
}

/** The letters in brackets after a name, as compared: "nit". */
const lettersOf = (name: string) => plain(/\(([^()]+)\)/.exec(name)?.[1] ?? '');

/**
 * Whether a list's choice could be the school though its name isn't the same: one has all the words
 * that tell the other from the rest ("Saltmarsh University" and "University of Saltmarsh"), and
 * they don't call themselves differently, as a college and a university do.
 */
function couldBe(choice: string, school: string): boolean {
  if (lettersOf(choice) !== '' && lettersOf(choice) === plain(school)) return true;
  return namesOf(choice).some((one) =>
    namesOf(school).some((other) => {
      const [kindsOfOne, kindsOfOther] = [one, other].map((name) =>
        wordsOf(name).filter((word) => KINDS.has(word)),
      );
      const differ =
        kindsOfOne !== undefined &&
        kindsOfOther !== undefined &&
        kindsOfOne.length > 0 &&
        kindsOfOther.length > 0 &&
        !kindsOfOne.some((kind) => kindsOfOther.includes(kind));
      if (differ) return false;
      const [a, b] = [tellingWords(one), tellingWords(other)];
      // A list's blank first choice has no words, and is no school.
      if (a.length === 0) return false;
      return a.every((word) => b.includes(word)) || b.every((word) => a.includes(word));
    }),
  );
}

/** The cities in a name, as their own schools write them. */
const citiesIn = (name: string): string[] =>
  name.split(/[\s,]+/).flatMap((word) => CITIES[plain(word)] ?? []);

/**
 * What to search a list for, to find a school, one after another: its name as written, without what
 * lists leave out, its second name, then the words that tell it from others, the longest first. A
 * list finds only what its own names hold, so a comma or an accent of the resume's can hide the
 * school from it.
 */
export function schoolSearches(school: string): string[] {
  const [own = school, second] = namesOf(school);
  const telling = tellingWords(own).filter((word) => word.length > 2);
  const longest = telling.toSorted((one, other) => other.length - one.length).slice(0, 2);
  const searches = [
    school.trim(),
    own.replace(/^the\s+/i, ''),
    second,
    ...citiesIn(own),
    ...longest,
  ];
  const seen = new Set<string>();
  return searches.flatMap((words) => {
    if (words === undefined || words === '' || seen.has(words.toLowerCase())) return [];
    seen.add(words.toLowerCase());
    return [words];
  });
}

/**
 * Whether a list may have the school after all, going by what it showed for `schoolSearches`: a
 * choice that could be it, or a name in letters ("NIT"), which a list may have in full.
 */
export const mayBeListed = (shown: readonly string[], school: string): boolean =>
  namesOf(school).every(hasShort) || shown.some((choice) => couldBe(choice, school));

/** What to search a list for, to show the choices that could be a school. */
export function nearSearches(school: string): string[] {
  const [own = school] = namesOf(school);
  const [longest = own] = tellingWords(own).toSorted((one, other) => other.length - one.length);
  return [longest, ...citiesIn(own)];
}

/** The choices that could be a school, each once, those that begin with its name first. */
export function nearSchools(choices: readonly string[], school: string): string[] {
  const [own = school] = namesOf(school);
  const near = [...new Set(choices)].filter((choice) => couldBe(choice, school));
  const begins = (choice: string) => plain(choice).startsWith(plain(own));
  return [...near.filter(begins), ...near.filter((choice) => !begins(choice))];
}

const OTHER = /^others?$/;
const NOT_LISTED =
  /^other (?:school|university|college|institution)s?$|\bnot (?:listed|on (?:the|this) list|in (?:the|this) list)\b/;

/** What to search a list for, to find its choice for a school it doesn't have. */
export const OTHER_SEARCHES = ['Other', 'not listed'] as const;

/** Which of a list's choices is for a school it doesn't have: "Other", "School not listed". */
export function otherAmong(choices: readonly string[]): number | undefined {
  for (const pattern of [OTHER, NOT_LISTED]) {
    const at = choices.findIndex((choice) => pattern.test(plain(choice)));
    if (at !== -1) return at;
  }
  return undefined;
}

/**
 * What to put in a field that asks for a school. A custom list is searched for it on the page, as
 * the choices it shows may be only the first of them. A list whose choices are all there takes the
 * one that names it, else its choice for a school it doesn't have, where none of them could be it:
 * fillfree isn't sure of that one, so it's shown to them to check.
 */
export function fitSchool(field: Field, school: string): Fit | undefined {
  if (field.locked || school.trim() === '' || !OPTION_KINDS.has(field.kind)) {
    return fit(field, school);
  }
  const labels = field.options.map(({ label }) => label);
  const same = schoolAmong(labels, school);
  const chosen = same === undefined ? undefined : field.options[same];
  if (chosen !== undefined) return { kind: 'option', option: chosen, sure: true };
  if (field.kind === 'combobox') {
    return { kind: 'text', text: school.trim(), sure: true, school: true };
  }
  const at = mayBeListed(labels, school) ? undefined : otherAmong(labels);
  const other = at === undefined ? undefined : field.options[at];
  return other === undefined
    ? undefined
    : { kind: 'option', option: other, sure: false, other: true };
}
