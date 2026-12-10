/**
 * The four pieces a told story needs (SPEC 4.14's strength bar), and which it has, found in code
 * as SPEC's nudges are, with no model asked: what was going on, their part, how it ended, and a
 * number.
 */
export const PIECES = ['situation', 'part', 'ending', 'number'] as const;
export type Piece = (typeof PIECES)[number];

/** Their own part: the story said with "I", "my" or "me". One told only as "we" asks for it. */
const THEIR_PART = /\b(i|i'm|i've|i'd|my|me|myself)\b/i;

/** How it ended, in the words a story ends with. */
const ENDING =
  /\b(in the end|eventually|finally|ended|end result|result(ed)?|so (we|i|it)|shipped|launched|delivered|finished|worked|didn't work|did not work|went live|on time|late|learn(ed|t)|since then|now (we|i|it))\b/i;

/** A figure: digits, a percentage, or any number in words. */
const NUMBER =
  // A number in words is one only as a whole word, in any language's letters: "tenía" isn't "ten".
  /\d|(?<![\p{L}\p{N}])(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(thir|four|fif|six|seven|eigh|nine)teen|(twen|thir|for|fif|six|seven|eigh|nine)ty|(hundred|thousand|million|billion|dozen)s?|half|double|twice)(?![\p{L}\p{N}])/iu;

/** The pieces a story's own words have. */
export function piecesIn(words: string): ReadonlySet<Piece> {
  const said = words.replace(/[‘’]/g, "'").trim();
  const found = new Set<Piece>();
  if (said === '') return found;
  found.add('situation');
  if (THEIR_PART.test(said)) found.add('part');
  if (ENDING.test(said)) found.add('ending');
  if (NUMBER.test(said)) found.add('number');
  return found;
}

/** The tap questions a story's gaps bring up, in the order they're asked, two at most. */
export function followUps(words: string): Piece[] {
  const has = piecesIn(words);
  if (!has.has('situation')) return [];
  return (['part', 'ending', 'number'] as const).filter((piece) => !has.has(piece)).slice(0, 2);
}

/** A failure story's own nudge (SPEC 4.14), for a question about something that went wrong. */
export const asksAboutFailure = (question: string): boolean =>
  /\b(fail|mistake|went wrong|didn't go|did not go|setback|regret)/i.test(
    question.replace(/[‘’]/g, "'"),
  );
