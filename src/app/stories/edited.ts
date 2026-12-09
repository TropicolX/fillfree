import type { BankEntry, Fact } from '../../bank/entry';
import { labelOf } from '../../bank/label';

/*
 * A story as the person changed it on the Stories page (SPEC 4.14's "edit"): its name,
 * their words, and its facts, one taken out or one added. Only what they changed is carried, so a
 * change made elsewhere while they edited, a theme tapped in the side panel say, stays.
 */

/** The most facts a story keeps, and the longest its words and a fact are, as the bank keeps them
 * (`BankEntry`). */
export const FACTS_MOST = 40;
export const WORDS_LONGEST = 10_000;
export const FACT_LONGEST = 200;

/** What the person changed in a story. */
export interface StoryEdit {
  /** Its new name, where they changed it. */
  name?: string;
  /** Their words as they now tell it, where they changed them. */
  words?: string;
  /** The facts they took out, by id. */
  removed: readonly string[];
  /** The facts they added, in the order they added them. */
  added: readonly string[];
}

/** Two facts that say the same, whatever their case or spacing. */
export const sameFact = (one: string, other: string): boolean =>
  one.trim().replace(/\s+/g, ' ').toLowerCase() === other.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * A story with the person's changes made: the name and words they gave, its facts less the ones
 * they took out, and the ones they added after them, confirmed, since they wrote them. A fact
 * that says what one kept says already isn't added twice: the kept one is confirmed instead, in
 * their words where it wasn't confirmed before, as the editor doesn't show those. None is added
 * past the most a story keeps.
 */
export function edited(
  story: Pick<BankEntry, 'label' | 'words' | 'facts'>,
  edit: StoryEdit,
): Pick<BankEntry, 'label' | 'words' | 'facts'> {
  const facts: Fact[] = story.facts.filter(({ id }) => !edit.removed.includes(id));
  const ids = new Set(facts.map(({ id }) => id));
  let next = 0;
  for (const text of edit.added) {
    const one = text.trim();
    if (one === '') continue;
    const same = facts.findIndex((fact) => sameFact(fact.text, one));
    const kept = facts[same];
    if (kept !== undefined) {
      if (!kept.confirmed) facts[same] = { ...kept, text: one, confirmed: true };
      continue;
    }
    if (facts.length >= FACTS_MOST) continue;
    let id: string;
    do {
      next += 1;
      id = `added-${String(next)}`;
    } while (ids.has(id));
    ids.add(id);
    facts.push({ id, text: one, confirmed: true });
  }
  return {
    label: edit.name === undefined ? story.label : labelOf(edit.name),
    words: edit.words === undefined ? story.words : edit.words.trim(),
    facts,
  };
}
