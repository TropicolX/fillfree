import type { Language } from './language';
import { ASKING_IN, type AskingIn } from './parts-languages';
import { LETTER } from './wording';

/**
 * The parts of a question that asks several things at once (SPEC 4.14: "Questions with several
 * parts are split, and fillfree checks that the answer covers every part"), each in its own words,
 * in the question's order. A question that asks one thing is one part. It's read in English, and
 * in its own language where that's another (`parts-languages.ts`).
 */
export function partsOf(question: string, language: Language = 'en'): string[] {
  const words = question.replace(/\s+/g, ' ').trim();
  const reading = readingOf(ASKING_IN[language]);
  const numbered = numberedParts(words);
  const asks =
    numbered === undefined
      ? sentencesThatAsk(words, reading)
      : // What's asked before the numbers counts too: "Tell us about yourself. Then: 1) … 2) …".
        // A lead-in that only introduces them ("Please answer:") doesn't.
        [
          ...asking(numbered.lead, reading).filter((sentence) => !introduces(sentence)),
          ...numbered.parts,
        ];
  const parts = asks
    .flatMap((ask) => joinedAsks(ask, reading))
    .map(tidy)
    .filter((part) => part !== '');
  return parts.length > 0 ? parts : [words];
}

/**
 * "(1) … (2) …", "1) … 2) …", "a) … b) …": the parts as numbered, where there are two or more,
 * and the words before the first.
 */
function numberedParts(words: string): { lead: string; parts: string[] } | undefined {
  const marks = /(?:^|\s)\(?([1-9]|[a-e])[.)]\s+/g;
  const found = [...words.matchAll(marks)];
  const labels = found.map((match) => match[1]);
  const inOrder =
    labels.length >= 2 &&
    labels.every((label, index) =>
      /\d/.test(labels[0] ?? '')
        ? label === String(index + 1)
        : label === String.fromCharCode(97 + index),
    );
  if (!inOrder) return undefined;
  return {
    lead: words.slice(0, found[0]?.index ?? 0),
    parts: found.map((match, index) => {
      const start = match.index + match[0].length;
      const end = found[index + 1]?.index ?? words.length;
      return words.slice(start, end);
    }),
  };
}

/**
 * What asks a thing: a question, or a sentence that tells them to ("Describe …", "Tell us …"),
 * after a word that only softens it ("Please describe …", "Briefly, tell us …").
 */
const ASKS =
  /^(?:(?:please|briefly|also|now|then|finally|in [^,]{1,40},)\s+)*(describe|tell|explain|share|give|list|walk|outline|include|name|summari[sz]e)\b/i;

/** How a question's own language asks, where that isn't English. */
interface Reading {
  /** A sentence telling them to answer: "Beschreiben Sie …", "Cuéntanos …". */
  tells?: RegExp;
  /**
   * Where it joins two asks: "… und wann …", with no split after a bare question word or before
   * one that asks nothing ("und wo möglich").
   */
  joined?: string;
}

function readingOf(asking: AskingIn | undefined): Reading {
  if (asking === undefined) return {};
  const asks = `(?:${asking.asks.join('|')})(?!${LETTER})`;
  const nothing = asking.asksNothing.length === 0 ? '' : `(?!${asking.asksNothing.join('|')})`;
  return {
    tells: new RegExp(
      `^(?:(?:${asking.softens.join('|')})\\s+)*(?:${asking.tells.join('|')})(?!${LETTER})`,
      'iu',
    ),
    joined: `(?<!(?<!${LETTER})${asks},?),? ${asking.and} (?=${asks})${nothing}`,
  };
}

/** A sentence of a question: all its words, and its own, without what follows on from it. */
interface Sentence {
  words: string;
  own: string;
}

/**
 * Its sentences: each ends with a mark and the next starts with a capital in any language ("Über
 * …"), a Spanish question's opening mark ("¿Por qué …?") or a bracket, as a rule after a question
 * may ("What did you learn? (150 words max)"), but not after a short dotted abbreviation ("e.g.",
 * "Mr.", "U.S.", and German's "z. B.", "d. h.", "u. a.", "bzw.", "ggf.", before nouns German
 * writes with a capital, and Swedish "t.ex.", Norwegian and Danish "f.eks." and the three's
 * "bl.a." and "dvs.", spaced or not ("t. ex.", "d. v. s."), before a name such as "Kajplan"), which
 * would cut a part short. After a question mark the next may start
 * with a figure too ("Why us? 200 words or fewer."); after a full stop it never does, as "No. 1"
 * and "Jan. 2020" go on. What's cut off there follows on from the sentence before
 * it, and goes on it, apart from its own words, unless it asks a thing of its own ("(Optional)
 * Describe a project.").
 */
function sentencesIn(words: string, reading: Reading): Sentence[] {
  const sentences: Sentence[] = [];
  for (const piece of words.split(
    /(?<=[.?!])(?<!\b(?:e\.g|i\.e|etc|vs|Mr|Mrs|Ms|Dr|St|z|bzw|ggf|t\.ex|f\.eks|dvs)\.)(?<!\b(?:z\. B|d\. h|u\. a|t\. ex|f\. eks|bl\. a|d\. v\. s)\.)(?<![A-Za-z]\.[A-Za-z]\.)\s+(?=[\p{Lu}([¿])|(?<=[?!])\s+(?=\d)/u,
  )) {
    const before = sentences.at(-1);
    if (before !== undefined && followsOn(piece, reading))
      before.words = `${before.words} ${piece}`;
    else sentences.push({ words: piece, own: piece });
  }
  return sentences;
}

/**
 * A piece cut off at a bracket or a figure that follows on from the sentence before it, as it asks
 * nothing alone: a rule ("(150 words max)", "200 words or fewer."), an aside, or an ask that goes
 * with the question ("Have you led a team? (If so, describe how.)", "Why should we hire you? 3
 * reasons, please."). It's never left out where its sentence isn't, so the draft answers it.
 */
const followsOn = (piece: string, reading: Reading) =>
  /^[([\d]/.test(piece) && !asks(piece, reading);

/**
 * Whether some words ask a thing: a question, or telling them to, read without an aside in one
 * pair of brackets before them. So "(Optional) Describe a project." asks, and words all in
 * brackets don't, alone. Two pairs apart aren't one: "(Optional) Describe a project you led (any
 * size)." asks too.
 */
function asks(words: string, reading: Reading): boolean {
  const asked = words.replace(/^[([][^()[\]]*[)\]]\s*/, '');
  return asked.endsWith('?') || ASKS.test(asked) || reading.tells?.test(asked) === true;
}

/**
 * The sentences that ask something, each with what follows on from it, leaving those that only
 * set the scene.
 */
const asking = (words: string, reading: Reading) =>
  sentencesIn(words, reading)
    .filter(({ own }) => asks(own, reading))
    .map((sentence) => sentence.words);

/**
 * A lead-in that only introduces the numbered parts, and asks nothing of its own: it ends with a
 * colon or with "the following", or it's the instruction alone ("Tell us").
 */
const introduces = (sentence: string) =>
  /:\s*$/.test(sentence) ||
  /\b(the following|below)[.\s]*$/i.test(sentence) ||
  /^(?:\w+\s+)*?(describe|tell|explain|share|give|list|outline|answer)(\s+(us|me))?[.\s]*$/i.test(
    sentence,
  );

/** Its sentences that ask something, or all of it where none does. */
function sentencesThatAsk(words: string, reading: Reading): string[] {
  const asks = asking(words, reading);
  return asks.length > 0 ? asks : [words];
}

/**
 * Not straight after a bare question word, or its comma: "what, how and why you changed it" and
 * "what, how, and why …" are one ask, its question words listed.
 */
const NOT_BARE = String.raw`(?<!\b(?:what|why|how|where|when|which|who),?)`;

/** A question word that asks nothing, only says when: "and where possible the results". */
const CONDITION = String.raw`(?:where|when) (?:possible|relevant|applicable|needed|necessary|appropriate)\b`;

/** Two asks joined by "and", the second with its own question word: "Why us, and what …?". */
const JOINED = String.raw`${NOT_BARE},? and (?=(?:what|why|how|where|when|which|who)\b)(?!${CONDITION})`;

/**
 * A sentence that asks with a question word from its start ("What …", "Tell us what …"), as a
 * list of asks does. Words that only lead up to the question ("In your own words, what …",
 * "Knowing what you know now, what …") don't, so a question word after them is no new ask.
 */
const ASKS_FROM_START =
  /^(?:(?:please|briefly|also)\s+)*(?:(?:describe|tell(?:\s+(?:us|me))?|explain|share)\s+)?(?:what|why|how)\b/i;

/**
 * Two asks joined in one sentence: "Why this role, and what would you bring to it?". Only where
 * the second starts with its own question word, so "what do you like and dislike" stays one. In
 * a sentence that asks from its start, asks listed with a comma are parts too ("What was the
 * goal, what got in the way, and what did you do?"), each after "what", "why" or "how" alone: a
 * comma before "which", "where" or "who" is more often what the ask is about ("a tool, which …").
 */
function joinedAsks(sentence: string, reading: Reading): string[] {
  const listed = ASKS_FROM_START.test(sentence)
    ? String.raw`|${NOT_BARE},(?= (?:what|why|how)\b)`
    : '';
  const own = reading.joined === undefined ? '' : `|${reading.joined}`;
  return sentence.split(new RegExp(JOINED + listed + own, 'iu'));
}

/** A part as it reads alone: no joining word or mark left at either end, a capital to start. */
function tidy(part: string): string {
  const trimmed = part.replace(/^[\s,;:-]+|[\s,;:]+$/g, '');
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/** What only makes telling them to a question: "Can you tell us about a time …?" */
const POLITELY =
  /^(?:can|could|would|will) you (?:please |briefly )?(?=(?:tell|describe|share|give|talk|walk)\b)/i;

/** Telling them to answer something of its own: "Walk us through what …", "Describe your role …". */
const ASKS_ITS_OWN = new RegExp(
  // Not "when": "Tell us about when a plan fell through." asks for the story.
  String.raw`${ASKS.source}(?:\s+(?:us|me|with|through|about|briefly|a (?:bit|little)|in (?:detail|your own words)))*[\s,:]+(?:(?:what|why|how|which|who|whose|where|whether|if)|(?:your|the) (?:role|part|goal|approach|actions?|steps|result|outcome|impact))\b`,
  'i',
);

/** What asks something of its own in another language, with none of its question words. */
const ITS_OWN_IN: Readonly<Partial<Record<Language, string>>> = {
  de: '(?:Ihre|deine|eure) (?:Rolle|Aufgabe)',
  fr: "ce (?:que|qui|qu(?=[’']))|(?:votre|ton) rôle",
  es: 'lo que|(?:tu|su) (?:papel|rol|función)',
  nl: '(?:je|jouw|uw) rol',
  pt: '(?:o )?(?:seu|teu) papel',
  it: '(?:quello|ciò) che|il (?:tuo|suo) ruolo',
  sv: 'det (?:du|ni|som)|(?:din|er) roll',
  no: 'det (?:du|dere|som)|din rolle|rollen din',
  da: 'det,? (?:du|I|som)|din rolle',
};

/** Words that join a clause to what's told as often as they ask: "une situation où …", "en gång när …". */
const WHERE_OR_WHEN = new Set(
  'wo wann où quand dónde cuándo waar wanneer onde quando dove när hvor når hvornår'.split(' '),
);

/** Whom it says to tell, between the telling and what's asked: "Erzählen Sie uns, wo …". */
const WHOM = 'sie|uns|mir|nous|moi|nos|me|ons|mij|oss|os|mig|meg';

/** Whether a part that tells them to answer, in another language than English, only asks for a story. */
function asksForStoryIn(
  part: string,
  language: Language,
  asking: AskingIn,
  tells: RegExp,
): boolean {
  const said = (words: readonly string[]) => `(?:${words.join('|')})(?!${LETTER})`;
  const anywhere = asking.asks.filter((word) => !WHERE_OR_WHEN.has(word));
  // Straight after the telling these ask too: "Beschreiben Sie, wo Sie …", "Décrivez ce que …".
  const straight = `${said(asking.asks)}|(?:(?:de|di|sobre|om|over|von) )?${said([ITS_OWN_IN[language] ?? '(?!)'])}`;
  return !new RegExp(
    `(?<!${LETTER})${said(anywhere)}|${tells.source}(?:[ -](?:${WHOM})(?!${LETTER}))*[\\s,:]+(?:${straight})`,
    'iu',
  ).test(part);
}

/** A part that asks for a story and nothing of it yet: "Tell us about a time …", "Describe a project …". */
function asksForStory(asked: string, language: Language): boolean {
  const part = asked.replace(POLITELY, '');
  // "Have you led a crew?" has an answer of its own.
  if (part === asked && asked.includes('?')) return false;
  // Its own language first: "describe" tells in Spanish as it does in English.
  const asking = ASKING_IN[language];
  const { tells } = readingOf(asking);
  if (asking !== undefined && tells?.test(part) === true)
    return asksForStoryIn(part, language, asking, tells);
  return ASKS.test(part) && !ASKS_ITS_OWN.test(part);
}

/**
 * The parts a story answers one at a time: all of them but a first that only asks for the story
 * ("Tell us about a time a plan fell through. What did you do, and how did it end?"), as telling it
 * is what answers that.
 */
export function partsOfStory(parts: readonly string[], language: Language = 'en'): string[] {
  const [first = '', ...rest] = parts;
  return rest.length > 0 && asksForStory(first, language) ? rest : [...parts];
}

/**
 * The parts a draft leaves out, by their place in the question: a draft is written a part at a
 * time, and a part with nothing written for it isn't covered.
 */
export function partsLeftOut(parts: readonly string[], written: readonly string[]): number[] {
  return parts.flatMap((_, index) => (/[\p{L}\p{N}]/u.test(written[index] ?? '') ? [] : [index]));
}
