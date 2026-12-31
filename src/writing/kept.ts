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

/** A word as it's compared: one kind of apostrophe, and no "’s", "’re" or "n’t" on its end. */
const bare = (word: string) =>
  word
    .toLowerCase()
    .replace(/['‘]/gu, '’')
    .replace(/(?:n’t|’(?:s|re|ve|ll|d|m))$/u, '');

/** An ending taken off a word, where a word of three letters or more is left. */
const without = (word: string, ending: RegExp, instead = '') => {
  const left = word.replace(ending, instead);
  return left.length >= 3 && /[aeiouy]/u.test(left) ? left : word;
};

/**
 * A word without its ending, so its forms are one: "plan", "plans", "planned" and "planning", or
 * "try", "tries" and "tried". It's for comparing, and needn't be a word: "note" and "noted" are both
 * "not".
 */
export function stemOf(word: string): string {
  const one = without(
    without(without(bare(word), /ies$/u, 'y'), /(?<=s|x|z|ch|sh)es$/u),
    /(?<![su])s$/u,
  );
  const done = without(without(without(one, /ied$/u, 'y'), /(?:ed|ing)$/u), /(?<=\p{L}{4})ly$/u);
  return without(done, /e$/u)
    .replace(/(\p{L})\1$/u, '$1')
    .replace(/y$/u, 'i');
}

/** The words of some text that carry what it says, each by its stem. */
export function stemsOf(text: string): Set<string> {
  const words = text.match(/[\p{L}\p{N}][\p{L}\p{N}'‘’]*/gu) ?? [];
  return new Set(
    words
      .map(bare)
      .filter((word) => (word.length > 2 || /^\p{N}+$/u.test(word)) && !JOINING.has(word))
      .map(stemOf),
  );
}

/** How much of a fact some text has, from none (0) to all of its words (1). */
export function shareOf(fact: string, text: string): number {
  const wanted = [...stemsOf(fact)];
  if (wanted.length === 0) return 1;
  const has = stemsOf(text);
  return wanted.filter((stem) => has.has(stem)).length / wanted.length;
}
