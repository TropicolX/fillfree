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

/** That nobody had to any more: "nobody sailed two nights running", not "nobody had a break". */
const NOBODY = '(nobody|no one)(?! (was|were|had|knew|could|wanted)\\b)';

/**
 * What came of it, as a clause of its own: something other than "I", and a verb that says how it
 * came out ("we hit every date", "the crossings never slipped"). "Got", "ran" and "went" tell a
 * story as often as they end one, so only with the words that make them an end.
 */
const CAME_OF_IT =
  '((we|it|they|both|everyone|everybody|both of \\w+|the \\w+|our \\w+)( all| both| still| then)?' +
  ' (made it|kept|hit|won|passed|held|sailed|agreed|doubled|halved|saved|never' +
  '|ran every|went (later|ahead|with)|got it done)' +
  `|${NOBODY})\\b`;

/** What came of it, at a sentence's start or after a comma, a dash, "and" or "but". */
const THEN_IT_CAME = new RegExp(
  `(^|[,;:—–]|\\s-|\\s(and|but))\\s*((and|but|then|so) )*${CAME_OF_IT}`,
  'i',
);

/**
 * What they did it for: "I swapped the shifts round so nobody sailed two nights running", "so that
 * the crossings ran every night". After a comma, or after how things stood, a "so" tells the
 * situation: "I was new, so nobody listened".
 */
const DID_IT_FOR = new RegExp(
  `\\b(we|i) (?!(was|were|am|are|had|have|felt)\\b)[^.!?\\n]*[^\\s,.!?]\\s+so (that ${CAME_OF_IT}|${NOBODY}\\b)`,
  'i',
);

/** The start of what they did about it: "The rota left us short, so I swapped the shifts". */
const SO_THEY_DID = /^.*?\bso (we|i)\b/i;

/**
 * Whether it says what came of what they did: in the sentence that says what they did ("so I put
 * both plans side by side, and we went later"), or in the last one, where a story ends. What's
 * between the two is more of the story. Only words are read, so where they don't say it plainly
 * it's taken as not said: asked how it ended, the person can say.
 */
function saysWhatCame(said: string): boolean {
  if (DID_IT_FOR.test(said)) return true;
  const sentences = said.split(/(?<=[.!?…])\s+|\n+/);
  const did = sentences.findIndex((sentence) => SO_THEY_DID.test(sentence));
  if (did === -1) return false;
  const after = sentences[did]?.replace(SO_THEY_DID, '') ?? '';
  const last = did < sentences.length - 1 ? (sentences.at(-1) ?? '') : '';
  return THEN_IT_CAME.test(after) || THEN_IT_CAME.test(last);
}

/** The pieces a story's own words have. */
export function piecesIn(words: string): ReadonlySet<Piece> {
  const said = words.replace(/[‘’]/g, "'").trim();
  const found = new Set<Piece>();
  if (said === '') return found;
  found.add('situation');
  if (THEIR_PART.test(said)) found.add('part');
  if (ENDING.test(said) || saysWhatCame(said)) found.add('ending');
  if (saysNumber(said)) found.add('number');
  return found;
}

/** The fewest words that tell what was going on, as they're typed or said. */
const TELLS_SOMETHING = 4;

/** The pieces a story has so far, as it's told: none until a few words in, as one letter says none. */
export const piecesTold = (words: string): ReadonlySet<Piece> =>
  words.trim().split(/\s+/).length < TELLS_SOMETHING ? new Set() : piecesIn(words);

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

/** The most questions a story's gaps bring up. */
export const MOST_FOLLOW_UPS = 2;

/** The tap questions a story's gaps bring up, in the order they're asked, two at most. */
export function followUps(words: string): Piece[] {
  const has = piecesIn(words);
  if (!has.has('situation')) return [];
  return (['part', 'ending', 'number'] as const)
    .filter((piece) => !has.has(piece))
    .slice(0, MOST_FOLLOW_UPS);
}

/** A failure story's own nudge (SPEC 4.14), for a question about something that went wrong. */
export const asksAboutFailure = (question: string): boolean =>
  /\b(fail|mistake|went wrong|didn't go|did not go|setback|regret)/i.test(
    question.replace(/[‘’]/g, "'"),
  );
