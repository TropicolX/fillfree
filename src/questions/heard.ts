import {
  CAREERS_PAGE_ELSEWHERE,
  HOW_HEARD_ELSEWHERE,
  OPTIONS_ELSEWHERE,
  type OptionWordings,
} from './heard-languages';
import { LANGUAGES, type Language } from './language';

/**
 * Where fillfree found a job, as a form's "how did you hear about us?" takes it (SPEC 4.14): the
 * words for a box, in the language it's asked in, and patterns for the option that says it, best
 * first. A form words its options its own way ("A job board", "Northwind's own site"), so an
 * option is found by what it says.
 */
export interface Heard {
  words: Readonly<Record<Language, string>>;
  options: readonly RegExp[];
}

/**
 * How a form asks where they found the job, in each language fillfree writes in. In English,
 * "hear" or "find out about" says so by itself, as the employer may be named after it ("How did
 * you find out about Northwind?"). Finding, learning, coming across or seeing say
 * so only with us, the job or the employer right after it, as "how did you learn TypeScript?"
 * asks something else, and so does "how did you find the onboarding for the
 * role?". The job may have a word before it that a posting uses ("the open position").
 */
const ASKED: Readonly<Record<Language, readonly RegExp[]>> = {
  en: [
    /\b(how|where) did you (first )?(hear|find out about)\b/,
    /\b(how|where) did you (first )?(find|learn|come across|see|discover)( out)?( about| of)? (us|(this|the|our) ((open|current|advertised|available|new|exciting) )?(job|role|position|opening|posting|vacancy|opportunity)|our (company|team))\b/,
  ],
  ...HOW_HEARD_ELSEWHERE,
};

/**
 * The language a question asking where they found the job is asked in ("How did you hear about
 * us?", "Comment avez-vous entendu parler de ce poste ?"), or nothing where it asks something
 * else. In lower case. English is read first, so an English question is answered in English.
 */
export const howHeardIn = (asked: string): Language | undefined =>
  LANGUAGES.find((language) => ASKED[language].some((wording) => wording.test(asked)));

/** Whether a question asks where they found the job, in any language fillfree writes in. */
export const asksHowHeard = (asked: string): boolean => howHeardIn(asked) !== undefined;

/** The same words in every language: a name. */
const named = (name: string): Readonly<Record<Language, string>> =>
  Object.fromEntries(LANGUAGES.map((language) => [language, name])) as Record<Language, string>;

/** An option's wordings for one thing it names, in every language but English. */
const elsewhere = (thing: keyof OptionWordings): readonly RegExp[] =>
  Object.values(OPTIONS_ELSEWHERE).flatMap((wordings) => wordings[thing]);

const JOB_BOARD = [/\bjob (board|site|listing|website)s?\b/, ...elsewhere('board')];
const ONLINE = [/\bonline\b/, ...elsewhere('online')];

/** An employer's own board, which the feed reads for the jobs on it. */
const EMPLOYER: Heard = {
  words: { en: 'Your careers page', ...CAREERS_PAGE_ELSEWHERE },
  options: [
    /\b(careers?|jobs) (page|site|website)\b/,
    ...elsewhere('careers'),
    /\b(company|employer)('s)? (own )?(web ?site|site)\b/,
    ...elsewhere('company'),
    /\bown (web ?site|site)\b/,
    /\bwebsite\b/,
    ...elsewhere('website'),
  ],
};

const Y_COMBINATOR = /\by ?combinator\b/;

const HACKER_NEWS: Heard = {
  words: named('Hacker News'),
  options: [/\bhacker ?news\b/, Y_COMBINATOR, ...JOB_BOARD, ...ONLINE],
};

/** By each source's own `id` (`feed/names.ts`). */
const BY_SOURCE: Readonly<Record<string, Heard>> = {
  greenhouse: EMPLOYER,
  lever: EMPLOYER,
  ashby: EMPLOYER,
  workable: EMPLOYER,
  recruitee: EMPLOYER,
  teamtailor: EMPLOYER,
  personio: EMPLOYER,
  careers: EMPLOYER,
  'hacker-news': HACKER_NEWS,
  'hn-who-is-hiring': HACKER_NEWS,
  'remote-ok': {
    words: named('Remote OK'),
    options: [/\bremote ?ok\b/, ...JOB_BOARD, ...ONLINE],
  },
  himalayas: {
    words: named('Himalayas'),
    options: [/\bhimalayas\b/, ...JOB_BOARD, ...ONLINE],
  },
  'new-grad': {
    words: named('GitHub'),
    options: [/\bgithub\b/, ...JOB_BOARD, ...ONLINE],
  },
  'startup-jobs': {
    words: named('Startup Jobs'),
    options: [/\bstartup\.?\s?jobs\b/, ...JOB_BOARD, ...ONLINE],
  },
  'work-at-a-startup': {
    words: named('Work at a Startup'),
    options: [/\bwork ?at ?a ?startup\b/, Y_COMBINATOR, ...JOB_BOARD, ...ONLINE],
  },
};

/** Where fillfree found a job from this source, or nothing for one it can't say. */
export const heardOn = (source: string): Heard | undefined => BY_SOURCE[source];

/** The option of a list that says where they found it, the best of them that's there. */
export function heardOption<T extends { label: string }>(
  options: readonly T[],
  heard: Heard,
): T | undefined {
  const said = (option: T) => option.label.toLowerCase().replace(/[‘’]/g, "'");
  for (const pattern of heard.options) {
    const found = options.find((option) => pattern.test(said(option)));
    if (found !== undefined) return found;
  }
  return undefined;
}
