import { sayDifferently } from '../../bank/disagreements';
import type { BankEntry, Fact } from '../../bank/entry';
import { labelOf } from '../../bank/label';
import { FACTS_MOST, sameFact, WORDS_LONGEST } from './edited';
import { nameOf } from './story-rows';

/*
 * Two stories made one on the Stories page (SPEC 4.14's "merge"), where the person told
 * the same thing twice. The story they merge into keeps its name, place and time, and takes in the
 * other's words, facts, endings, themes and uses. Where the two say the same thing with different
 * numbers ("led 4 people", "led 6 people"), the person says which is right before they merge:
 * fillfree never picks one (SPEC 4.14), and in one story the two would no longer be asked about,
 * as `disagreementsIn` compares different entries.
 */

/** Two confirmed facts, one in each story, that say the same thing with different numbers. */
export interface Clash {
  kept: Fact;
  other: Fact;
}

/** Which of a clash's facts is right: the one in the story merged into, or the other story's. */
export type Right = 'kept' | 'other';

/** The person's answer to each clash, by its key (`clashKey`). */
export type Answers = Readonly<Partial<Record<string, Right>>>;

/**
 * A clash's key, for its answer: both facts' ids and words. Where either fact changes before the
 * merge (in another tab), the answer given to it answers nothing, and the merge asks again.
 */
export const clashKey = ({ kept, other }: Clash): string =>
  JSON.stringify([kept.id, kept.text, other.id, other.text]);

/** The parts of a story a merge makes. */
export type MergedParts = Pick<
  BankEntry,
  | 'profileId'
  | 'label'
  | 'words'
  | 'facts'
  | 'taps'
  | 'when'
  | 'where'
  | 'questionKinds'
  | 'people'
  | 'exactFigures'
  | 'private'
  | 'uses'
>;

/** Two stories made one, or why they can't be. */
export type Merged =
  | { kind: 'merged'; story: MergedParts }
  /** Together they'd have more confirmed facts than a story keeps. */
  | { kind: 'too-many-facts'; count: number }
  /** Together their words would be longer than a story keeps. */
  | { kind: 'too-long' };

/** The most endings and kinds of question a story keeps, as the bank keeps them (`BankEntry`). */
const TAPS_MOST = 30;
const KINDS_MOST = 20;
const PEOPLE_MOST = 20;

/** The clashes between two stories, in the order of the first one's facts. */
export function clashesOf(
  kept: Pick<BankEntry, 'facts'>,
  other: Pick<BankEntry, 'facts'>,
): Clash[] {
  return kept.facts.flatMap((one) =>
    one.confirmed
      ? other.facts
          .filter((two) => two.confirmed && sayDifferently(one.text, two.text))
          .map((two) => ({ kept: one, other: two }))
      : [],
  );
}

/** A list's items, each once, in the order they first come. */
const once = <T>(items: readonly T[]): T[] =>
  items.filter((item, at) => items.indexOf(item) === at);

/**
 * `other` merged into `kept`, with `answers` saying which fact is right in each of their clashes
 * (`clashesOf`); it throws where one has no answer, as fillfree never picks one.
 *
 * - Its name stays the one it was shown by, even where that came from a fact.
 * - Their words, each told once, the story's own first.
 * - Its facts, then the other's, less those the person said were wrong. A fact both tell is kept
 *   once, confirmed where either confirmed it. Past the most a story keeps, facts not confirmed
 *   make way, as only confirmed ones reach an answer; where the confirmed ones alone are too many,
 *   it doesn't merge.
 * - Where and when it happened: its own, else the other's.
 * - The endings and themes of both, and every application that used either, once, from the first
 *   time it did.
 * - Private where either was, so nothing the person kept out of answers gets back in.
 * - Offered under the profile both were, or under every profile where they differ, so the other's
 *   facts stay offered where they were.
 */
export function merged(kept: MergedParts, other: MergedParts, answers: Answers): Merged {
  const wrong = new Set(
    clashesOf(kept, other).map((clash) => {
      const right = answers[clashKey(clash)];
      if (right === undefined) throw new Error('Each clash needs its answer.');
      return right === 'kept' ? clash.other : clash.kept;
    }),
  );

  const words = once([kept.words.trim(), other.words.trim()].filter((one) => one !== '')).join(
    '\n\n',
  );
  if (words.length > WORDS_LONGEST) return { kind: 'too-long' };

  const facts = kept.facts.filter((fact) => !wrong.has(fact));
  const ids = new Set(kept.facts.map(({ id }) => id));
  let next = 0;
  for (const fact of other.facts) {
    if (wrong.has(fact)) continue;
    const same = facts.findIndex((one) => sameFact(one.text, fact.text));
    const there = facts[same];
    if (there !== undefined) {
      if (fact.confirmed && !there.confirmed)
        facts[same] = { ...there, text: fact.text, confirmed: true };
      continue;
    }
    let id = fact.id;
    while (ids.has(id)) {
      next += 1;
      id = `merged-${String(next)}`;
    }
    ids.add(id);
    facts.push({ ...fact, id });
  }
  const confirmed = facts.filter((fact) => fact.confirmed).length;
  if (confirmed > FACTS_MOST) return { kind: 'too-many-facts', count: confirmed };
  let room = FACTS_MOST - confirmed;
  const fit = facts.filter((fact) => {
    if (fact.confirmed) return true;
    room -= 1;
    return room >= 0;
  });

  const uses = [...kept.uses, ...other.uses]
    .sort((one, two) => one.at - two.at)
    .filter(
      (use, at, all) => all.findIndex((one) => one.applicationId === use.applicationId) === at,
    );

  return {
    kind: 'merged',
    story: {
      profileId: kept.profileId === other.profileId ? kept.profileId : null,
      label: kept.label !== '' ? kept.label : labelOf(nameOf(kept)),
      words,
      facts: fit,
      taps: once([...kept.taps, ...other.taps]).slice(0, TAPS_MOST),
      when: kept.when ?? other.when,
      where: kept.where ?? other.where,
      questionKinds: once([...kept.questionKinds, ...other.questionKinds]).slice(0, KINDS_MOST),
      // Who's who in both, as they said: the kept story's answer where both name someone.
      people: [
        ...kept.people,
        ...other.people.filter(({ name }) => !kept.people.some((one) => one.name === name)),
      ].slice(0, PEOPLE_MOST),
      // Their sums as told only where both stories let them go so (SPEC 4.14).
      exactFigures: kept.exactFigures && other.exactFigures,
      private: kept.private || other.private,
      uses,
    },
  };
}

/**
 * `other` merged into `kept` (`merged`), as the bank keeps it: `kept`'s id, shelf, and where it
 * came from. It throws where they can't be merged, so a merge whose stories changed since the
 * person looked (in another tab) changes nothing.
 */
export function mergeInto(kept: BankEntry, other: BankEntry, answers: Answers): BankEntry {
  const result = merged(kept, other, answers);
  if (result.kind !== 'merged') throw new Error(`These stories can't be merged: ${result.kind}.`);
  return { ...kept, ...result.story };
}
