import type { BankEntry, Said } from '../../bank/entry';
import { peopleIn, unplaced } from '../../writing/people';

/*
 * "People in it" on a story (SPEC 4.14: "Other people's names become 'a client' or 'my manager'
 * … unless the person says otherwise"; DESIGN 6, the Stories page): who the story names, and how
 * fillfree says each, for the person to change.
 */

/** Who someone is to them, as the story card offers it, by what a request says for each. */
export const WHO: readonly { id: string; label: string }[] = [
  { id: 'my manager', label: 'My manager' },
  { id: 'a colleague', label: 'A colleague' },
  { id: 'someone I managed', label: 'Someone I managed' },
  { id: 'a client', label: 'A client' },
  { id: 'someone', label: 'Someone else' },
];

/** Their name kept, sent as it is. */
export const THEIR_NAME = 'their name';
/** Not a person: sent as it is too, as the name of something. */
export const NO_ONE = 'no one';
/** As their words say who they are ("my manager, Priya"): nothing chosen over it. */
export const AS_WORDS = 'as their words say';

/** Someone a story names, and how fillfree says them now. */
export interface Named {
  name: string;
  /** What's chosen (`WHO`'s ids, `THEIR_NAME`, `NO_ONE`, `AS_WORDS`): none where nothing says. */
  chosen: string | undefined;
  /** Who their words say they are, where they do ("my manager"). */
  words?: string;
}

/** What's chosen for an answer the person gave. */
const chosenFor = ({ name, as }: Said) => (as === null ? NO_ONE : as === name ? THEIR_NAME : as);

/**
 * The people a story names, each once by their whole name, in the order its words name them:
 * those it says who they are, those the person answered for, and names with nothing around them,
 * with nothing chosen. What the profile in use names (`named`) and where the story happened are
 * never people, as requests have it.
 */
export function namedIn(
  { words, facts, people, where }: Pick<BankEntry, 'words' | 'facts' | 'people' | 'where'>,
  named: readonly string[] = [],
): Named[] {
  const known = where === null ? named : [...named, where.name];
  const texts = [words, ...facts.filter(({ confirmed }) => confirmed).map(({ text }) => text)];
  const rows: Named[] = [];
  const add = (row: Named) => {
    if (!rows.some((one) => one.name === row.name)) rows.push(row);
  };
  for (const person of peopleIn(texts, known, people)) {
    const told = people.find(({ name }) => name === person.name);
    if (told !== undefined) add({ name: person.name, chosen: chosenFor(told) });
    else if (person.first.startsWith('someone') || person.first === 'another person')
      add({ name: person.name, chosen: 'someone' });
    else add({ name: person.name, chosen: AS_WORDS, words: person.first });
  }
  // Those they keep or said are no one aren't people to `peopleIn`, but are theirs to change.
  for (const told of people) add({ name: told.name, chosen: chosenFor(told) });
  for (const { name } of unplaced(texts, known, people)) add({ name, chosen: undefined });
  const at = (name: string) => {
    const where = texts.join('\n').indexOf(name);
    return where === -1 ? Infinity : where;
  };
  return rows.sort((one, other) => at(one.name) - at(other.name));
}

/** The story's people with what's chosen for one of them changed. */
export function withChoice(people: readonly Said[], name: string, chosen: string): Said[] {
  const rest = people.filter((one) => one.name !== name);
  if (chosen === AS_WORDS) return rest;
  return [...rest, { name, as: chosen === THEIR_NAME ? name : chosen === NO_ONE ? null : chosen }];
}
