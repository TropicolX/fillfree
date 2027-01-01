/*
 * How much of what they gave a draft still tells (SPEC 4.14: code "says which facts go where"). A
 * draft says a fact in other words than theirs, so it's held to the few that carry it, by their
 * stems: "annoyed they had to chase me" is kept by "they'd had to chase me down about it".
 */

/** Words that carry no fact: how a sentence is joined, and what any story has. */
const JOINING = new Set(
  (
    'about after again ago all also although and another any are around away back because been ' +
    'before being bit both but came can could did does doing done down each even ever every for ' +
    'from get gets getting give given goes going gone got had has have having her here him his how ' +
    'into its just kept knew know let like lot made make many more most much need needed never not ' +
    'now off one only onto other our out over own put really said same saw say see she should some ' +
    'still such take taken than that the their them then there these they thing things this those ' +
    'though through too took until upon use used very want wanted was way well went were what when ' +
    'where which while who why will with without work would yet you your'
  ).split(' '),
);

/** A word as it's compared: one kind of apostrophe, and none on its end, nor "’s", "’re" or "n’t". */
const bare = (word: string) =>
  word
    .toLowerCase()
    .replace(/['‘]/gu, '’')
    .replace(/’+$/u, '')
    .replace(/(?:n’t|’(?:s|re|ve|ll|d|m))$/u, '');

/** An ending taken off a word, where a word of three letters or more is left. */
const without = (word: string, ending: RegExp, instead = '') => {
  const left = word.replace(ending, instead);
  return left.length >= 3 ? left : word;
};

/**
 * A word without its ending, so its forms are one: "plan", "plans", "planned" and "planning", or
 * "try", "tries" and "tried". It's for comparing, and needn't be a word: "note" and "noted" are both
 * "not".
 */
export function stemOf(word: string): string {
  const one = without(without(bare(word), /ies$/u, 'y'), /(?<![su])s$/u);
  // The "ed" of "disagreed" is its "ee" and a "d", and that of "succeed" is its own.
  const past = without(without(one, /ied$/u, 'y'), /(?:(?<!e)ed|(?<=eed)(?:ed|ing)|(?<!eed)ing)$/u);
  const done = without(past, /(?<=\p{L}{4})ly$/u).replace(/(?<=\p{L}{2})eed$/u, 'ee');
  return without(done, /(?<!e)e$/u)
    .replace(/([^\P{L}e])\1$/u, '$1')
    .replace(/y$/u, 'i');
}

/** A text's numbers with no comma in them, so "1,400" is one word and "1400" the same one. */
export const withoutCommas = (text: string) => text.replace(/(?<=\d),(?=\d{3})/gu, '');

/** The words of some text that carry what it says, each by its stem. */
export function stemsOf(text: string): Set<string> {
  const words = withoutCommas(text).match(/[\p{L}\p{N}][\p{L}\p{N}'‘’]*/gu) ?? [];
  return new Set(
    words
      .map(bare)
      .filter((word) => (word.length > 2 || /^\p{N}+$/u.test(word)) && !JOINING.has(word))
      .map(stemOf),
  );
}

/** How many of some text's words that carry what it says are in nothing they gave. */
export function wordsBeyond(text: string, given: string): number {
  const theirs = stemsOf(given);
  return [...stemsOf(text)].filter((stem) => !theirs.has(stem)).length;
}

/** How much of a fact some text has, from none (0) to all of its words (1). */
export function shareOf(fact: string, text: string): number {
  const wanted = [...stemsOf(fact)];
  if (wanted.length === 0) return 1;
  const has = stemsOf(text);
  return wanted.filter((stem) => has.has(stem)).length / wanted.length;
}
