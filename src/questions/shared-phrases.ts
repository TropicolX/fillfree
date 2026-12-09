/*
 * Phrasing different people's answers share (SPEC 4.14's blind judges: "code also finding no
 * phrase of five words or more shared between different people's answers beyond the question's
 * own words"): what fillfree writes the same way for everyone is a tell.
 */

/** An answer: whose it is, the question it answers, and what they gave it in their own words. */
export interface Said {
  readonly who: string;
  readonly asked: string;
  readonly words: string;
  /** Their words, their line and what they tapped, as they gave them for this answer. */
  readonly theirs: string;
}

/** A phrase two people's answers both have, as its words run, and whose answers they are. */
export interface Shared {
  readonly between: readonly [string, string];
  readonly phrase: string;
}

/** The fewest words a shared phrase has. */
const FEWEST = 5;

/** Words as compared: one case, one kind of apostrophe, without the punctuation between them. */
const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/’/g, "'")
    .split(/[^\p{L}\p{N}']+/u)
    .map((word) => word.replace(/^'+|'+$/g, ''))
    .filter((word) => word !== '');

/** A question's words as an answer says them back: "you want to join" as "I want to join". */
const AS_THEIRS: Readonly<Record<string, string>> = {
  you: 'i',
  your: 'my',
  yours: 'mine',
  "you're": "i'm",
  yourself: 'myself',
  are: 'am',
};

/** Every run of `FEWEST` words in some words, joined by a space. */
function runsOf(words: readonly string[]): Set<string> {
  const runs = new Set<string>();
  for (let at = 0; at + FEWEST <= words.length; at += 1) {
    runs.add(words.slice(at, at + FEWEST).join(' '));
  }
  return runs;
}

/** The runs a question has, as it's asked and as an answer says it back. */
function askedRuns(asked: string): Set<string> {
  const words = wordsOf(asked);
  return new Set([...runsOf(words), ...runsOf(words.map((word) => AS_THEIRS[word] ?? word))]);
}

/** The longest runs of `FEWEST` words or more two lists of words both have, each where it ends. */
function commonRuns(first: readonly string[], second: readonly string[]): string[][] {
  const runs: string[][] = [];
  // How many words in a row end at each place in both, one row of the table at a time.
  let above = new Array<number>(second.length + 1).fill(0);
  for (let at = 1; at <= first.length; at += 1) {
    const row = new Array<number>(second.length + 1).fill(0);
    for (let to = 1; to <= second.length; to += 1) {
      if (first[at - 1] !== second[to - 1]) continue;
      const long = (above[to - 1] ?? 0) + 1;
      row[to] = long;
      const ends = at === first.length || to === second.length || first[at] !== second[to];
      if (long >= FEWEST && ends) runs.push(first.slice(at - long, at));
    }
    above = row;
  }
  return runs;
}

/**
 * The phrases two people's answers share beyond the questions' own words: each run as long as it
 * goes, so "the thing I'm most proud of making" is one phrase, not two, where some run of
 * `FEWEST` words in it is neither the question's nor in what each of them gave.
 */
function sharedRuns(one: Said, other: Said): string[] {
  const asked = new Set([...askedRuns(one.asked), ...askedRuns(other.asked)]);
  const theirs = runsOf(wordsOf(one.theirs));
  const bothGave = new Set([...runsOf(wordsOf(other.theirs))].filter((run) => theirs.has(run)));
  return commonRuns(wordsOf(one.words), wordsOf(other.words))
    .filter((run) => [...runsOf(run)].some((five) => !asked.has(five) && !bothGave.has(five)))
    .map((run) => run.join(' '));
}

/** Whether one phrase is all inside another, word for word. */
const inside = (phrase: string, longer: string) =>
  phrase !== longer && ` ${longer} `.includes(` ${phrase} `);

/**
 * The phrases different people's answers share beyond the questions' own words, each once for
 * each two people and the longest found, in the order the answers come: two people as their first
 * answers come, whichever of them answers first after.
 */
export function sharedPhrases(answers: readonly Said[]): Shared[] {
  const people = [...new Set(answers.map(({ who }) => who))];
  const found = new Map<string, Set<string>>();
  for (const [at, one] of answers.entries()) {
    for (const other of answers.slice(at + 1)) {
      if (one.who === other.who) continue;
      const two = [one.who, other.who].sort((a, b) => people.indexOf(a) - people.indexOf(b));
      const pair = JSON.stringify(two);
      const phrases = found.get(pair) ?? new Set<string>();
      for (const phrase of sharedRuns(one, other)) phrases.add(phrase);
      found.set(pair, phrases);
    }
  }
  return [...found].flatMap(([pair, phrases]) => {
    const between = JSON.parse(pair) as [string, string];
    return [...phrases]
      .filter((phrase) => ![...phrases].some((longer) => inside(phrase, longer)))
      .map((phrase) => ({ between, phrase }));
  });
}
