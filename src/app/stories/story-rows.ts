import type { BankEntry } from '../../bank/entry';
import { asName } from '../../bank/label';
import { STORY_THEMES, themesOf } from '../../questions/themes';
import { DOT } from '../../lib/text';
import { figure } from '../../lib/written-in';

/** The most characters of their words a row's title takes: a line, not a paragraph. */
const START_LONGEST = 80;

/** A kept story as the Stories page lists it. */
export interface StoryRow {
  id: string;
  title: string;
  /**
   * Where it happened, how many facts are kept, how many applications used it and "Private", or
   * nothing where none of them is so.
   */
  meta: string;
  /** The common questions it's on: the first, with "and 2 more" where there are more; or nothing. */
  on: string;
}

/** The start of some words, cut at a word to fit, with "…" where it was cut. */
function startOf(words: string): string {
  const one = words.trim().replace(/\s+/g, ' ');
  return one.length <= START_LONGEST
    ? one
    : `${one.slice(0, START_LONGEST - 1).replace(/\s+\S*$/, '')}…`;
}

/** How many facts are kept, in words: "1 fact", "3 facts", or nothing for none. */
export function factsKept(count: number): string {
  if (count === 0) return '';
  return count === 1 ? '1 fact' : `${figure(count)} facts`;
}

/** How many applications used it, in words, or nothing for none. */
function usedIn(count: number): string {
  if (count === 0) return '';
  return count === 1 ? 'Used in 1 application' : `Used in ${figure(count)} applications`;
}

/** The common questions a story is on, by the first one's name: "Taking the lead and 1 more". */
function questionsOn(kinds: readonly string[]): string {
  const [first, ...more] = themesOf(kinds).flatMap(
    (theme) => STORY_THEMES.find(({ id }) => id === theme)?.name ?? [],
  );
  if (first === undefined) return '';
  return more.length === 0 ? first : `${first} and ${figure(more.length)} more`;
}

/**
 * A story's name as it's shown: its label, else the first fact they confirmed, else the start of
 * their words, starting with a capital; or nothing, for one with none of them.
 */
export function nameOf(entry: Pick<BankEntry, 'label' | 'words' | 'facts'>): string {
  const first = entry.facts.find(({ confirmed }) => confirmed);
  return asName(entry.label !== '' ? entry.label : (first?.text ?? startOf(entry.words)));
}

/**
 * A kept story as the Stories page lists it (DESIGN 7): its name (`nameOf`), or "A story you
 * started" for one with none; under it where it happened, with how many facts they confirmed,
 * how many applications used it, and "Private" for one kept out of answers; and the common
 * questions it's on. Only confirmed facts count, as only they reach an answer (SPEC 4.14). A use
 * is kept once per application (`recordUse`), so their count is the applications'.
 */
export function storyRow(entry: BankEntry): StoryRow {
  const facts = entry.facts.filter(({ confirmed }) => confirmed);
  const name = nameOf(entry);
  const title = name !== '' ? name : 'A story you started';
  const meta = [
    entry.where?.name ?? '',
    factsKept(facts.length),
    usedIn(entry.uses.length),
    entry.private ? 'Private' : '',
  ]
    .filter((part) => part !== '')
    .join(DOT);
  return { id: entry.id, title, meta, on: questionsOn(entry.questionKinds) };
}
