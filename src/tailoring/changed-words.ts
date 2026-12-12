import { compared } from '../ai/backed';

/*
 * What a new line says differently from the one it replaces, word by word, for the tailoring
 * view to mark as with the highlighter. The new line is cut into runs, each marked or not, that
 * put together are the line as it is; words next to each other that are both new make one run,
 * with the space between them, so a mark doesn't break in the middle of a phrase.
 */

/** A run of a new line: its words as written, and whether they're new to it. */
export interface Run {
  words: string;
  marked: boolean;
}

/** A word as it's matched: one case, one kind of quote and dash, no punctuation at its ends. */
const keyOf = (word: string) => compared(word).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

/** For each word in `now`, whether it's among the longest run of words both lines say in order. */
function keptIn(was: readonly string[], now: readonly string[]): boolean[] {
  // The longest common subsequence, by the usual table, read back from its end.
  const longest = Array.from({ length: was.length + 1 }, () =>
    new Array<number>(now.length + 1).fill(0),
  );
  for (let i = was.length - 1; i >= 0; i -= 1) {
    for (let j = now.length - 1; j >= 0; j -= 1) {
      const row = longest[i] ?? [];
      row[j] =
        was[i] === now[j]
          ? (longest[i + 1]?.[j + 1] ?? 0) + 1
          : Math.max(longest[i + 1]?.[j] ?? 0, row[j + 1] ?? 0);
    }
  }
  const kept = now.map(() => false);
  let i = 0;
  let j = 0;
  while (i < was.length && j < now.length) {
    if (was[i] === now[j]) {
      kept[j] = true;
      i += 1;
      j += 1;
    } else if ((longest[i + 1]?.[j] ?? 0) >= (longest[i]?.[j + 1] ?? 0)) i += 1;
    else j += 1;
  }
  return kept;
}

const isSpace = (token: string) => /^\s+$/u.test(token);

/** The new line in runs, each marked where its words aren't in the line it replaces. */
export function changedWords(was: string, now: string): Run[] {
  const tokens = now.split(/(\s+)/u).filter((token) => token !== '');
  const words = tokens.filter((token) => !isSpace(token));
  const kept = keptIn((was.match(/\S+/gu) ?? []).map(keyOf), words.map(keyOf));
  const isWord = words.map((word) => keyOf(word) !== '');
  const said = words.map((_, at) => isWord[at] === true && kept[at] !== true);
  // A word that's all punctuation is new only between two new words, so a mark runs through it.
  const isNew = words.map((_, at) => {
    if (isWord[at] === true) return said[at] === true;
    const before = isWord.findLastIndex((word, other) => word && other < at);
    const after = isWord.findIndex((word, other) => word && other > at);
    return said[before] === true && said[after] === true;
  });
  let word = -1;
  const marks = tokens.map((token) => {
    if (!isSpace(token)) {
      word += 1;
      return isNew[word] === true;
    }
    // A space is marked between two new words, so a mark runs on through a phrase.
    return isNew[word] === true && isNew[word + 1] === true;
  });
  const runs: Run[] = [];
  tokens.forEach((token, at) => {
    const marked = marks[at] === true;
    const last = runs.at(-1);
    if (last?.marked === marked) last.words += token;
    else runs.push({ words: token, marked });
  });
  return runs;
}
