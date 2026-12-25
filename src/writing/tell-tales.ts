/*
 * Tell-tale phrases and patterns in a draft (SPEC 4.14): each sentence that trips one, where it
 * sits and why, so only those are rewritten and the rest of the answer stays as it was written.
 */

/** Why a sentence trips. */
export type TellTale =
  /** Passionate, leverage, fast-paced, thrive, synergy, a dynamic team. */
  | 'a buzzword'
  /** "I'm excited to", "I am thrilled", "I'm eager". */
  | 'excited'
  /** "Not only… but also" in one sentence. */
  | 'not only'
  | 'an exclamation mark'
  /** An em dash, or a spaced dash where the answer has two or more. */
  | 'a dash'
  /** A list of three, where two or more sentences have one. */
  | 'a list of three'
  /** The answer's first sentence, where it opens as an earlier answer did (`openings.ts`). */
  | 'an opening used before'
  /** A sentence that says they did more than they told fillfree: "led" for "helped" (`claims.ts`). */
  | 'a stronger claim'
  /** A sentence that has them still at a job they've left: "I run" (`still-there.ts`). */
  | 'a job left, told as now'
  /**
   * A sentence that names fillfree, or the chips they tapped on its cards, which the employer
   * never sees: "I tapped the people as the reason".
   */
  | 'fillfree named'
  /** An answer from taps that sets one above the rest: "the one I actually use" (`from-taps.ts`). */
  | 'one set apart'
  /** An answer from taps that says there's more they didn't say: "I haven't said how I used it". */
  | 'more left unsaid';

/** A sentence of a draft: its words, and where they sit (`end` is just past the last of them). */
export interface Sentence {
  start: number;
  end: number;
  words: string;
}

/** A sentence that trips, and every reason it does. */
export interface Tripped extends Sentence {
  why: readonly TellTale[];
}

/** A stop that ends an abbreviation, not a sentence: "e.g.", "Mr.", "Dr.". */
const ABBREVIATION = /(?:^|[\s(])(?:e\.g|i\.e|Mr|Mrs|Ms|Mx|Dr|Prof|St|vs)\.$/i;

/** A list item's marker, as a bullet point starts its line: "- ", "* " or "• ". */
export const LIST_MARKER = /^[-*•]\s+/;

/**
 * The draft's sentences, each from one stop to the next or to its line's end, with the quotes or
 * brackets that close it, and trimmed. A stop is followed by a space or the end, so "3.5" and
 * "example.com" stay whole. A list item's marker at the start of its line isn't part of its first
 * sentence, so a rewrite of that sentence keeps the bullet.
 */
export function sentencesOf(text: string): Sentence[] {
  const found: Sentence[] = [];
  const add = (from: number, to: number) => {
    let start = from;
    let end = to;
    while (start < end && /\s/.test(text.charAt(start))) start += 1;
    const marker = LIST_MARKER.exec(text.slice(start, end));
    const lineStart = text.lastIndexOf('\n', start - 1) + 1;
    if (marker !== null && text.slice(lineStart, start).trim() === '') {
      start += marker[0].length;
    }
    while (end > start && /\s/.test(text.charAt(end - 1))) end -= 1;
    if (end > start) found.push({ start, end, words: text.slice(start, end) });
  };
  let from = 0;
  for (const stop of text.matchAll(/[.!?]+["'”’)\]]*(?=\s|$)|\n/g)) {
    const line = stop[0] === '\n';
    const end = line ? stop.index : stop.index + stop[0].length;
    if (!line && ABBREVIATION.test(text.slice(from, end))) continue;
    add(from, end);
    from = end;
  }
  add(from, text.length);
  return found;
}

/** The buzzwords the writing prompt names, in their forms. */
const BUZZWORDS: readonly RegExp[] = [
  /\bpassionate(?:ly)?\b/i,
  /\bleverag(?:e|es|ed|ing)\b/i,
  /\bfast[- ]paced\b/i,
  /\bthriv(?:e|es|ed|ing)\b/i,
  /\bsynerg(?:y|ies|istic)\b/i,
  /\bdynamic (?:team|environment|workplace|company|culture|role|world|industry|organi[sz]ation|individual|professional|leader)s?\b/i,
];

const EXCITED =
  /\bI(?:'m|’m| am)\s+(?:so\s+|really\s+|very\s+|truly\s+)?(?:excited|thrilled|delighted|eager)\b/i;
/** fillfree and the words of its cards, as their own words, in any language's letters. */
const CARD_WORDS: readonly RegExp[] = [
  /(?<![\p{L}\p{N}])fillfree(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])tap(?:s|ped|ping)?(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])chips?(?![\p{L}\p{N}])/iu,
];
const NOT_ONLY = /\bnot only\b.*\bbut\b/i;
const SPACED_DASH = / [-–] /g;
/**
 * How a sentence opens when it says who did it: a pronoun, or "my", "our" and their kin. They're a
 * closed set, as the ways an opening phrase can start ("Late in the evening,") aren't.
 */
const WHO = /^(?:i|we|he|she|they|you|it|my|our|his|her|their|your|its)$/i;

const wordsIn = (text: string): string[] =>
  text
    .trim()
    .split(/\s+/)
    .filter((word) => word !== '');

/**
 * Whether three items are a list: each one word ("clear, short and plain"), or each starting with
 * the same word ("the port radar, the starboard lights and the VHF radio"). Two words apiece isn't
 * enough, as "steady hands" can't be told from a clause, "costs fell".
 */
function alike(items: readonly (readonly string[])[]): boolean {
  if (items.every((item) => item.length === 1)) return true;
  const head = (items[0]?.[0] ?? '').toLowerCase();
  return items.every(([word = '']) => word.toLowerCase() === head);
}

/**
 * Whether some words list three things: "the radar, the lights and the radio", "clear, concise,
 * and compelling". A list's items run alike, so the second sets how long each is: the first is as
 * many words at the end of the piece before it, never cut to fit ("I fixed the
 * engine, the crew rested…"), and the last as many after "and".
 */
export function listsThree(words: string): boolean {
  const pieces = words.replace(/[.!?]+["'”’)\]]*$/, '').split(/,\s+/);
  for (let at = 0; at + 1 < pieces.length; at += 1) {
    const before = wordsIn(pieces[at] ?? '');
    // A sentence's first piece gives an item only where it opens with who did it ("I checked the
    // radar, …"), so no opening phrase does, however long: "Late in the evening,
    // the radar and the radio failed". A sentence that opens otherwise has its list unseen there.
    if (at === 0 && !WHO.test(before[0] ?? '')) continue;
    const next = pieces[at + 1] ?? '';
    // "A, B and C": the next piece holds the last two. "A, B, and C": the one after, the last.
    const joined = /^(.+?) (?:and|or) (.+)$/.exec(next);
    const oxford = /^(?:and|or) (.+)$/.exec(pieces[at + 2] ?? '');
    const pairs = [
      joined === null ? undefined : [wordsIn(joined[1] ?? ''), wordsIn(joined[2] ?? '')],
      oxford === null ? undefined : [wordsIn(next), wordsIn(oxford[1] ?? '')],
    ];
    for (const pair of pairs) {
      if (pair === undefined) continue;
      const [second = [], rest = []] = pair;
      const size = second.length;
      if (alike([before.slice(-size), second, rest.slice(0, size)])) return true;
    }
  }
  return false;
}

/**
 * Each sentence of the draft that trips a tell-tale, with why. `theirs` is what they gave the
 * request (their story, line and taps): a buzzword, "I'm excited" or a word of fillfree's cards
 * ("tapped") they wrote themselves is theirs to keep. `asked` is the employer's words, the question
 * and the form's hint under it: a word of fillfree's cards there is theirs ("our chip designs").
 */
export function tellTalesIn(text: string, theirs = '', asked = ''): Tripped[] {
  const sentences = sentencesOf(text);
  const buzzwords = BUZZWORDS.filter((word) => !word.test(theirs));
  const excited = !EXCITED.test(theirs);
  const cardWords = CARD_WORDS.filter((word) => !word.test(theirs) && !word.test(asked));
  const dashes = (text.match(SPACED_DASH) ?? []).length + text.split('—').length - 1;
  const threes = sentences.filter(({ words }) => listsThree(words)).length;
  const tripped: Tripped[] = [];
  for (const sentence of sentences) {
    const { words } = sentence;
    const why: TellTale[] = [];
    if (buzzwords.some((word) => word.test(words))) why.push('a buzzword');
    if (excited && EXCITED.test(words)) why.push('excited');
    if (NOT_ONLY.test(words)) why.push('not only');
    if (words.includes('!')) why.push('an exclamation mark');
    if (words.includes('—') || (dashes >= 2 && / [-–] /.test(words))) why.push('a dash');
    if (threes >= 2 && listsThree(words)) why.push('a list of three');
    if (cardWords.some((word) => word.test(words))) why.push('fillfree named');
    if (why.length > 0) tripped.push({ ...sentence, why });
  }
  return tripped;
}

/** The sentences that tripped, with each of `more` tripping for `why` as well, in the draft's order. */
export function alsoTripped(
  tripped: readonly Tripped[],
  more: readonly Sentence[],
  why: TellTale,
): Tripped[] {
  const byStart = new Map(tripped.map((one) => [one.start, one]));
  for (const sentence of more) {
    const was = byStart.get(sentence.start);
    byStart.set(sentence.start, { ...sentence, why: [...(was?.why ?? []), why] });
  }
  return [...byStart.values()].sort((one, other) => one.start - other.start);
}

/**
 * The draft with each of the sentences given replaced by its rewrite, in order, and every other
 * character as it was.
 */
export function rewritten(text: string, sentences: readonly Sentence[], into: readonly string[]) {
  if (sentences.length !== into.length)
    throw new Error('A rewrite for every sentence, and no more.');
  let result = text;
  for (const [index, { start, end }] of [...sentences.entries()].reverse()) {
    result = `${result.slice(0, start)}${into[index] ?? ''}${result.slice(end)}`;
  }
  return result;
}
