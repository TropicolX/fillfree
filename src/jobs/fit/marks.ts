import type { PostingPart } from '../../boards/description';
import {
  askingLines,
  BREAKS,
  degreesSaid,
  keyOf,
  linesOf,
  sayingLines,
  wordsOf,
  type PostingLine,
  type Said,
} from './asks';
import type { FitPoint, Gap, JobFit } from './fit';
import { languagesSaid } from './languages-asked';
import { yearsSaid } from './years-asked';

/*
 * Where a posting says what its fit names (DESIGN 7, "Its fit marked in the posting"): each thing
 * the profile has and each it doesn't show, once, where the posting asks for it, else where it
 * first says it. Read in code from the same lines the fit was worked out from.
 */

/** A run of a line's characters. */
export interface Run {
  from: number;
  to: number;
}

/** A run of a posting that its fit names. */
export interface Mark extends Run {
  /** Its part's place in the posting, and its line's in the part. */
  part: number;
  at: number;
  /** Whether the profile has it, or doesn't show it. */
  has: boolean;
}

/** A text's words as they're written, each with where it is. */
const WORD = /[\p{L}\p{M}\p{N}]+(?:[.\-‐‑/'’][\p{L}\p{M}\p{N}]+)*[+#]*/gu;

/**
 * Each place a text says a term, by the words the fit compares (`keyOf`), so "board" is found in
 * "boards" and "route planning" in "Route-planning", and none across a comma or a dash.
 */
export function runsOf(text: string, term: string): Run[] {
  const key = keyOf(wordsOf(term));
  const words = [...text.matchAll(WORD)].map(({ index, 0: word }) => ({
    from: index,
    to: index + word.length,
    folded: wordsOf(word),
  }));
  return words.flatMap(({ from }, first) => {
    const folded: string[] = [];
    for (const { to, folded: next } of words.slice(first)) {
      if (BREAKS.test(text.slice(from, to))) return [];
      folded.push(...next);
      const said = keyOf(folded);
      if (said === key) return [{ from, to }];
      if (!key.startsWith(`${said} `)) return [];
    }
    return [];
  });
}

/** Where a text says each of these terms, one after another as they're listed. */
export function inTurn(text: string, terms: readonly string[]): Run[] {
  const runs: Run[] = [];
  for (const term of terms) {
    const run = runsOf(text, term).find(({ from }) => from >= (runs.at(-1)?.to ?? 0));
    if (run !== undefined) runs.push(run);
  }
  return runs;
}

/** Where a line says what a posting asks in years, a degree or a language. */
function saysAsk(ask: Exclude<FitPoint | Gap, { kind: 'title' | 'terms' }>, line: string): Run[] {
  const those = <T>(said: readonly Said<T>[], asked: T) =>
    said.filter(({ says }) => says === asked).map(({ from, to }) => ({ from, to }));
  switch (ask.kind) {
    case 'years':
      return those(yearsSaid(line), ask.asked);
    case 'degree':
      return those(degreesSaid(line), ask.asked);
    case 'language':
      return those(languagesSaid(line), ask.language);
  }
}

/** A posting's marks, in its order, none over another. */
export function marksIn(
  parts: readonly PostingPart[],
  { fits, gaps, words }: Pick<JobFit, 'fits' | 'gaps' | 'words'>,
): Mark[] {
  const lines = linesOf(parts);
  const asked = ({ kind }: PostingLine) => kind === 'asks' || kind === 'bonus';
  const askedFirst = [...lines.filter(asked), ...lines.filter((line) => !asked(line))];
  const saying = sayingLines(lines);
  const asking = askingLines(lines);
  const marks: Mark[] = [];
  const mark = (among: readonly PostingLine[], runs: (line: string) => Run[], has: boolean) => {
    for (const { line, part, at } of among) {
      const free = runs(line).find(
        ({ from, to }) =>
          !marks.some(
            (other) => other.part === part && other.at === at && other.from < to && from < other.to,
          ),
      );
      if (free === undefined) continue;
      marks.push({ part, at, ...free, has });
      return;
    }
  };
  const markAll = (points: readonly (FitPoint | Gap)[], has: boolean) => {
    for (const point of points) {
      // Its title is the job's, over the posting, not in it.
      if (point.kind === 'title') continue;
      if (point.kind === 'terms') {
        for (const term of point.terms) mark(askedFirst, (line) => runsOf(line, term), has);
      } else {
        const among = point.kind === 'language' ? asking : saying;
        mark(among, (line) => saysAsk(point, line), has);
      }
    }
  };
  markAll(fits, true);
  markAll(gaps, false);
  markAll([{ kind: 'terms', terms: words }], false);
  return marks.sort((a, b) => a.part - b.part || a.at - b.at || a.from - b.from);
}
