import { saysNumber } from '../writing/says-number';

/**
 * The four pieces a told story needs (SPEC 4.14's strength bar), and which it has, found in code
 * as SPEC's nudges are, with no model asked: what was going on, their part, how it ended, and a
 * number.
 */
export const PIECES = ['situation', 'part', 'ending', 'number'] as const;
export type Piece = (typeof PIECES)[number];

/** Each piece as the story card's checklist and a story's strength name it (DESIGN 6 and 7). */
export const PIECE_NAMES: Readonly<Record<Piece, string>> = {
  situation: 'What was going on',
  part: 'Your part',
  ending: 'How it ended',
  number: 'A number',
};

/** Their own part: the story said with "I", "my" or "me". One told only as "we" asks for it. */
const THEIR_PART = /\b(i|i'm|i've|i'd|my|me|myself)\b/i;

/** How it ended, in the words a story ends with: "it worked", and not "I worked with" someone. */
const ENDING =
  /\b(in the end|eventually|finally|ended|end result|result(ed)?|shipped|launched|delivered|finished|(it|that|this|which|they) (all )?(worked|held)|didn't work|did not work|went live|on time|late|learn(ed|t)|since then|now (we|i|it))\b/i;

/** Who or what an ending is about: not "I", whose clause is more of their part. */
const CAME_OF_IT = '(we|it|they|nobody|no one|everyone|everybody|both)';

/**
 * What they did about it, then what came of it, told of something else than "I": "so I put both
 * plans side by side, and we went later", "so I swapped the shifts. The crossings ran.", "I swapped
 * them round so nobody sailed two nights running". With only their part after "so I", there's no
 * ending: "so I took the crossing. I'd never done it before."
 */
const DID_THEN = new RegExp(
  `\\bso (we|i)\\b[^]*?([,.;:!?\\n—–]|\\s-|\\sand)\\s*((and|but|then|so) )*${CAME_OF_IT}\\b` +
    '|\\bso (we|i)\\b[^.!?\\n]*[.!?\\n]+\\s*(the|our)\\b' +
    `|\\b(we|i)\\b[^.!?\\n]*\\bso (that )?${CAME_OF_IT}\\b`,
  'i',
);

/** The pieces a story's own words have. */
export function piecesIn(words: string): ReadonlySet<Piece> {
  const said = words.replace(/[‘’]/g, "'").trim();
  const found = new Set<Piece>();
  if (said === '') return found;
  found.add('situation');
  if (THEIR_PART.test(said)) found.add('part');
  if (ENDING.test(said) || DID_THEN.test(said)) found.add('ending');
  if (saysNumber(said)) found.add('number');
  return found;
}

/**
 * The pieces a kept story has: those in its words, how it ended where one is kept, and a number
 * where a fact they confirmed has one, as the story card keeps its answers to its questions.
 */
export function storyPieces({
  words,
  taps,
  facts,
}: {
  words: string;
  taps: readonly string[];
  facts: readonly { text: string; confirmed: boolean }[];
}): ReadonlySet<Piece> {
  const has = new Set(piecesIn(words));
  if (taps.length > 0) has.add('ending');
  if (facts.some(({ text, confirmed }) => confirmed && saysNumber(text))) has.add('number');
  return has;
}

/**
 * A kept story's strength in words (DESIGN 7, "A head says how far you've come"): how many of the
 * four parts it has, then those it doesn't, as what would make it stronger: "3 of 4 parts." and
 * "A number would make it stronger.", then "All 4 parts." alone; one not told yet, how to start.
 */
export function strengthWords(has: ReadonlySet<Piece>): readonly [count: string, more?: string] {
  const of = PIECES.length;
  if (has.size === of) return [`All ${of} parts.`];
  if (has.size === 0) return [`0 of ${of} parts.`, 'Tell it in your words to start.'];
  const missing = PIECES.filter((piece) => !has.has(piece)).map((piece, at) =>
    at === 0 ? PIECE_NAMES[piece] : PIECE_NAMES[piece].toLowerCase(),
  );
  const last = missing.pop() ?? '';
  const named = missing.length === 0 ? last : `${missing.join(', ')} and ${last}`;
  return [`${has.size} of ${of} parts.`, `${named} would make it stronger.`];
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
