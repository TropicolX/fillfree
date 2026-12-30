import { countryCodeOf } from '../bank/standing';

/*
 * The same job from two sources (SPEC 4.3: "Duplicate postings across sources are
 * merged"): each listing's company and title, normalised into a key two sources share, and
 * whether their places can be one place. Cautious on purpose: two jobs merged wrongly would hide
 * one from the person, while one job shown twice only repeats it.
 */

/** Words as they're compared: lower case, no accents, "&" as "and", one space between words. */
const plain = (words: string) =>
  words
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** A company's legal form, as the last word of its name: never what tells two companies apart. */
export const LEGAL_FORMS = [
  'inc',
  'incorporated',
  'llc',
  'llp',
  'lp',
  'ltd',
  'limited',
  'plc',
  'corp',
  'corporation',
  'co',
  'gmbh',
  'ag',
  'se',
  'sa',
  'sas',
  'sarl',
  'srl',
  'spa',
  'bv',
  'nv',
  'oy',
  'ab',
  'as',
  'asa',
  'aps',
  'pty',
  'pte',
  'kk',
];
const LEGAL = new Set(LEGAL_FORMS);

/**
 * What boards put in brackets that never tells two jobs apart: who may apply ("m/f/d", "H/F",
 * "all genders"), and where it's worked ("Remote", "Hybrid", "On-site"), which the places weigh
 * (`placesFit`). Anything else in brackets, a team, the hours, a kind of contract, stays: "Engineer
 * (Backend)" and "Engineer (Frontend)" are two jobs.
 */
const NOISE =
  /^(m [fw] [dx]|[fw] m [dx]|[mw] [mw] [dx]|h f|f h|all genders|any gender|remote|hybrid|on ?site|in office)$/;

/** A title's short words, as their long ones. */
const SHORT: Readonly<Record<string, string>> = { sr: 'senior', snr: 'senior', jr: 'junior' };

/** Whether a word, as `companyKey` reads it, is a company's legal form: "ltd", "inc", "gmbh". */
export const isLegalForm = (word: string): boolean => LEGAL.has(word);

/** A company's name as two sources share it: "Practice Studio, Inc." is "practice studio". */
export function companyKey(company: string): string {
  const words = plain(company).split(' ').filter(Boolean);
  while (words.length > 1 && LEGAL.has(words.at(-1) ?? '')) words.pop();
  return words.join(' ');
}

/**
 * A title as two sources share it: what boards put in brackets that never tells two jobs apart is
 * left out (`NOISE`), and "Sr." is "senior". Anything else stays: "Engineer, Payments" and
 * "Engineer, Growth" are two jobs.
 */
export function titleKey(title: string): string {
  const bare = title.replace(
    /\(([^)]*)\)|\[([^\]]*)\]/g,
    (whole, round?: string, square?: string) =>
      NOISE.test(plain(round ?? square ?? '')) ? ' ' : ` ${whole} `,
  );
  return plain(bare)
    .split(' ')
    .filter(Boolean)
    .map((word) => SHORT[word] ?? word)
    .join(' ');
}

/** The key two listings of one job share, or nothing for one with no company, which never merges. */
export function matchOf({ company, title }: { company: string; title: string }): string {
  const by = companyKey(company);
  const what = titleKey(title);
  return by === '' || what === '' ? '' : `${by}|${what}`;
}

/**
 * What a place is called: its first part that has a name, as "oslo" for "Oslo, Norway". A country is
 * by its code, however it's written: "no" for "Remote (Norway)". One that's only "Remote" has none.
 */
export const nameOfPlace = (place: string): string =>
  place
    .split(/[,;|/]/)
    .map((part) => plain(part).split(' '))
    .map((words) => words.filter((word) => word !== 'remote').join(' '))
    .map((name) => countryCodeOf(name)?.toLowerCase() ?? name)
    .find((name) => name !== '') ?? '';

/**
 * Whether two places, each in its source's own words, can be one: either says nothing, their
 * first parts are the same ("Oslo, Norway" and "Oslo"), or one's words are all in the other's
 * ("Remote" and "Remote (EU)"). Offices in two cities are two jobs.
 */
export function placesFit(one: string, other: string): boolean {
  if (plain(one) === '' || plain(other) === '') return true;
  const first = (place: string) => plain(place.split(/[,;|/]/)[0] ?? '');
  if (first(one) !== '' && first(one) === first(other)) return true;
  const words = (place: string) => new Set(plain(place).split(' '));
  const [a, b] = [words(one), words(other)];
  return [...a].every((word) => b.has(word)) || [...b].every((word) => a.has(word));
}
