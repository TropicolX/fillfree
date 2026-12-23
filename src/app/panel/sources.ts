import { cameWords } from '../applications/answer-words';
import type { Proposed } from './proposed';

/*
 * "What goes in" under where each value comes from, each source said once (DESIGN 7, "Kept answers
 * at "Fill it""), as a queue's ready row says them.
 */

/** A source and the rows from it. */
export interface Source {
  /** Where they come from, in words: "From your profile". */
  words: string;
  rows: Proposed[];
}

/** Rows that share a line: kept answers by the company they named, a resume with a letter. */
function keyOf({ from, company }: Proposed): string {
  if (from === 'kept') return `kept ${company ?? ''}`;
  return from === 'letter' ? 'file' : from;
}

/** A source's line, for how many rows it has. */
function wordsOf(from: Proposed['from'], company: string | undefined, count: number): string {
  switch (from) {
    case 'kept':
      return cameWords(company === undefined ? { from } : { from, company }, count);
    case 'profile':
    case 'saved':
    case 'job':
      return cameWords({ from });
    case 'file':
    case 'letter':
      return 'From your documents';
  }
}

/**
 * The rows under their sources: answers kept from earlier forms first, as the ones to check, then
 * each other source where the form first reaches it. Each source's rows keep the form's order.
 */
export function bySource(rows: readonly Proposed[]): Source[] {
  const sources = new Map<string, Proposed[]>();
  for (const row of rows) {
    const key = keyOf(row);
    sources.set(key, [...(sources.get(key) ?? []), row]);
  }
  const all = Array.from(sources.values()).flatMap((theirs) => {
    const [first] = theirs;
    return first === undefined
      ? []
      : [{ words: wordsOf(first.from, first.company, theirs.length), rows: theirs }];
  });
  const kept = (source: Source) => source.rows[0]?.from === 'kept';
  return [...all.filter(kept), ...all.filter((source) => !kept(source))];
}
