import type { BankEntry, Where } from './entry';

/**
 * What a one tap question keeps on an entry (SPEC 4.14, "If one piece is missing, it asks one tap
 * question"): where a story happened; whether a fact heard in it is right, confirmed where it is
 * and taken off where it isn't; or a figure two entries disagree on, in the words of the one they
 * said is right, confirmed as they picked it.
 */
export type Settled =
  { where: Where } | { fact: string; right: boolean } | { fact: string; text: string };

/** An entry with what a one tap question kept on it. A fact no longer there changes nothing. */
export function settle(entry: BankEntry, settled: Settled): BankEntry {
  if ('where' in settled) return { ...entry, where: settled.where };
  const { fact } = settled;
  if ('right' in settled) {
    return {
      ...entry,
      facts: settled.right
        ? entry.facts.map((each) => (each.id === fact ? { ...each, confirmed: true } : each))
        : entry.facts.filter(({ id }) => id !== fact),
    };
  }
  return {
    ...entry,
    facts: entry.facts.map((each) =>
      each.id === fact ? { ...each, text: settled.text, confirmed: true } : each,
    ),
  };
}
