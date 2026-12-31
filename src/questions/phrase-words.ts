/*
 * Words as the shared-phrasing checks compare them (SPEC 4.14's blind judges): code's own
 * (`shared-phrases.ts`) and the judge's findings, which code holds to the same words
 * (`shared-wording.ts`).
 */

/** Some text as a pattern that matches only itself. */
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Text in one case, with one kind of apostrophe. */
const folded = (text: string) => text.toLowerCase().replace(/[‘’]/g, "'");

/**
 * Words as compared: one case, one kind of apostrophe, without the punctuation between them. A
 * name is one word, however many it's written in, so "the people at Practice Studio" is as long as
 * "the people at Northwind", and so is the name with "'s" on it.
 */
export function wordsOf(text: string, names: readonly string[] = []): string[] {
  const named = [...names]
    .sort((one, other) => other.length - one.length)
    .map((name) => escaped(folded(name)).replace(/\s+/g, '\\s+'));
  const word = new RegExp(
    [
      ...named.map((name) => `(?<![\\p{L}\\p{N}])${name}(?:'s)?(?![\\p{L}\\p{N}])`),
      // A word starts at a letter or digit, so a quote mark before a name leaves the name whole.
      "[\\p{L}\\p{N}][\\p{L}\\p{N}']*",
    ].join('|'),
    'gu',
  );
  return [...folded(text).matchAll(word)].map(([found]) =>
    found.replace(/'+$/g, '').replace(/\s+/g, ' '),
  );
}

/**
 * A question's words as an answer says them back: "you want to join" as "I want to join", and
 * "what draws you to" as "what draws me to"; and "join our team" as "join your team".
 */
const AS_THEIRS: Readonly<Record<string, readonly string[]>> = {
  you: ['i', 'me'],
  your: ['my'],
  yours: ['mine'],
  "you're": ["i'm"],
  yourself: ['myself'],
  our: ['your'],
  are: ['am'],
};

/** A question's words, each as it's asked and as an answer may say it back. */
export const saidBack = (asked: string, names: readonly string[] = []) =>
  wordsOf(asked, names).map((word) => [word, ...(AS_THEIRS[word] ?? [])]);

/** Every run of `size` words in some words, each word one of those it may be, joined by a space. */
export function runsOf(words: readonly (readonly string[])[], size: number): Set<string> {
  const runs = new Set<string>();
  for (let at = 0; at + size <= words.length; at += 1) {
    let ways = [''];
    for (const word of words.slice(at, at + size)) {
      ways = ways.flatMap((way) => word.map((one) => (way === '' ? one : `${way} ${one}`)));
    }
    for (const way of ways) runs.add(way);
  }
  return runs;
}

/** Every run of `size` words in some words, as they're written. */
export const writtenRuns = (words: readonly string[], size: number) =>
  runsOf(
    words.map((word) => [word]),
    size,
  );
