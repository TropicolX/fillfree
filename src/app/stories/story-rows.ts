import type { BankEntry } from '../../bank/entry';
import { asName } from '../../bank/label';

/** The most characters of their words a row's title takes: a line, not a paragraph. */
const START_LONGEST = 80;

/** A kept story as the Stories page lists it. */
export interface StoryRow {
  id: string;
  title: string;
  /** Where it happened and how many facts are kept, or nothing where neither is known. */
  meta: string;
}

/** The start of some words, cut at a word to fit, with "…" where it was cut. */
function startOf(words: string): string {
  const one = words.trim().replace(/\s+/g, ' ');
  return one.length <= START_LONGEST
    ? one
    : `${one.slice(0, START_LONGEST - 1).replace(/\s+\S*$/, '')}…`;
}

/** How many facts are kept, in words: "1 fact", "3 facts", or nothing for none. */
function factsKept(count: number): string {
  if (count === 0) return '';
  return count === 1 ? '1 fact' : `${count.toLocaleString()} facts`;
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
 * started" for one with none; and under it where it happened, with how many facts they
 * confirmed, and "Private" for one kept out of answers. Only confirmed facts count, as only they
 * reach an answer (SPEC 4.14).
 */
export function storyRow(entry: BankEntry): StoryRow {
  const facts = entry.facts.filter(({ confirmed }) => confirmed);
  const name = nameOf(entry);
  const title = name !== '' ? name : 'A story you started';
  const meta = [entry.where?.name ?? '', factsKept(facts.length), entry.private ? 'Private' : '']
    .filter((part) => part !== '')
    .join(' · ');
  return { id: entry.id, title, meta };
}
