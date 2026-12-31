/*
 * How much of what they gave a draft still tells (SPEC 4.14: code "says which facts go where"). A
 * draft says a fact in other words than theirs, so it's held to the few that carry it, by their
 * stems: "annoyed they had to chase me" is kept by "they'd had to chase me down about it".
 */

/** Words that carry no fact: how a sentence is joined, and what any story has. */
const JOINING = new Set(
  (
    'about after again ago all also although and another any are around away back because been ' +
    'before being bit both but came can could did didn’t does doesn’t doing done don’t down each ' +
    'even ever every for from get gets getting give given goes going gone got had hadn’t has have ' +
    'having her here him his how i’d i’ll i’m i’ve into isn’t it’s its just kept knew know let like ' +
    'lot made make many more most much need needed never not now off one only onto other our out ' +
    'over own put really said same saw say see she should some still such take taken than that ' +
    'that’s the their them then there these they they’d thing things this those though through too ' +
    'took until upon use used very want wanted was wasn’t way we’d well went were weren’t what when ' +
    'where which while who why will with without won’t work would wouldn’t yet you your'
  ).split(' '),
);

/** A word without its ending, so "missed", "misses" and "missing" are one. */
const stemOf = (word: string) =>
  word.replace(/’s$/u, '').replace(/(?:ing|ied|ies|ed|es|ly|(?<!s)s|e|y)$/u, '');

/** The words of some text that carry what it says, each by its stem. */
export function stemsOf(text: string): Set<string> {
  const words =
    text
      .toLowerCase()
      .replace(/['‘]/gu, '’')
      .match(/[\p{L}\p{N}][\p{L}\p{N}’]*/gu) ?? [];
  return new Set(
    words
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
