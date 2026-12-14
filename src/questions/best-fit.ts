import { plain } from '../engine/fit';
import type { Profile } from '../profiles/profile';
import { COMMON } from './language';

/*
 * The order a question's entries are tried in (SPEC 4.14: "fillfree picks the best fit"): the
 * one that shares most of its words first, however each is told ("automated" meets
 * "automation"), counting none of the words said all the time, then the one that shares most of
 * the profile's track. Code's own reading, with no model asked, so the order is the same every
 * time: their AI still says whether a story answers the question as it writes (the fit check).
 */

/** How much of a word is compared: its first letters, so "automated" meets "automation". */
const STEM = 5;

/** The shortest word that can say what a question asks about: "the", "did" and "own" can't. */
const SHORTEST = 4;

/**
 * The words English says all the time, those a question is asked in, the front of a "didn't",
 * and the few that nearly every answer about work says ("people", "work"): none says what a
 * question asks about.
 */
const SAID_ALL_THE_TIME = [
  'about above after again against also although always among another anything around away back',
  'because been before being below between both came come comes coming could does doing done down',
  'during each either else enough even ever every from gave gets getting give given gives goes',
  'going gone have having here however into itself just keep kept know less like made make makes',
  'making many might more most much must myself near need never often once only onto other others',
  'ours over quite rather really same seem should since some someone something still such sure',
  'take taken takes took than that their theirs them themselves then there these they thing things',
  'think this those though through thus together toward towards until upon very want wanted wants',
  'well went were what whatever when where whether which while whole whom whose will with within',
  'without would your yours yourself',
  'didn doesn wasn weren aren haven hasn hadn couldn wouldn shouldn mustn',
  'answer briefly describe example explain fewer particular please question recent recently',
  'sentences share situation specific tell time times told used using walk words',
  'people work worked working',
].join(' ');

/** A text's words as they're compared: their stems, with no accents or capitals, letters only. */
const stemsOf = (text: string): Set<string> =>
  new Set(
    plain(text)
      .split(' ')
      .filter((word) => word.length >= SHORTEST && /^\p{L}+$/u.test(word))
      .map((word) => word.slice(0, STEM)),
  );

/** The stems that say nothing: English's, and those every language uses all the time. */
const SAYS_NOTHING = stemsOf([SAID_ALL_THE_TIME, ...Object.values(COMMON).flat()].join(' '));

/** A text's stems that can say what it's about. */
const telling = (text: string): string[] =>
  [...stemsOf(text)].filter((stem) => !SAYS_NOTHING.has(stem));

/** Whether two stems are one word told two ways: one starts the other ("help" and "helpe"). */
const meet = (one: string, other: string) => one.startsWith(other) || other.startsWith(one);

/** How many of a question's stems some text shares, each counted once. */
const sharing = (asked: readonly string[], text: string): number => {
  const theirs = telling(text);
  return asked.filter((stem) => theirs.some((their) => meet(stem, their))).length;
};

/** How many of a question's words some text shares, each counted once. */
export const sharedWords = (question: string, text: string): number =>
  sharing(telling(question), text);

/** What a kept entry says, as far as its fit to a question goes. */
interface Kept {
  createdAt: number;
  label: string;
  words: string;
  facts: readonly { text: string }[];
}

/** An entry's label, words and facts, as its fit to a question is read from. */
const keptText = ({ label, words, facts }: Kept): string =>
  [label, words, ...facts.map(({ text }) => text)].join(' ');

/** How many of a question's words an entry's label, words and facts share. */
export const fitOf = (question: string, entry: Kept): number =>
  sharedWords(question, keptText(entry));

/**
 * A profile's track, as entries are picked to fit it (SPEC 4.14): the work it's for, in its name,
 * headline, jobs' titles and skills. Never the places they worked, which every story told there
 * shares.
 */
export const trackOf = ({
  name,
  headline,
  experience,
  skills,
}: Pick<Profile, 'name' | 'headline' | 'experience' | 'skills'>): string =>
  [name, headline, ...experience.map(({ title }) => title), ...skills.map((skill) => skill.name)]
    .filter((words) => words !== '')
    .join('\n');

/**
 * Entries in the order a question's draft tries them: the one whose label, words and facts share
 * most of the question's words first; among those that share as many, the one that shares most of
 * the profile's `track` (`trackOf`), so the engineer profile's technical story comes before a
 * writing one; and newest first among those. The question's words come first, as they say most
 * that an entry answers it.
 */
export function byFit<Entry extends Kept>(
  question: string,
  entries: readonly Entry[],
  track = '',
): Entry[] {
  const asked = telling(question);
  const theirs = telling(track);
  const shared = new Map(
    entries.map((entry) => {
      const text = keptText(entry);
      return [entry, { asked: sharing(asked, text), track: sharing(theirs, text) }];
    }),
  );
  const of = (entry: Entry) => shared.get(entry) ?? { asked: 0, track: 0 };
  return [...entries].sort(
    (one, other) =>
      of(other).asked - of(one).asked ||
      of(other).track - of(one).track ||
      other.createdAt - one.createdAt,
  );
}
