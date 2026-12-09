import type { PostingPart } from '../boards/description';
import { boardNamedFor } from '../boards/names';

/*
 * Hooks for a "why us" answer (SPEC 4.14's "Company research for "why us""): things
 * about the company a person could say drew them, for them to tick. Here, the ones in a posting's
 * own words, found in code, so there are hooks with no AI at all.
 */

/**
 * Where a hook came from: the job's posting, a page of the company's own site at an address, or a
 * page a web search quoted.
 */
export type HookSource =
  { source: 'posting' } | { source: 'site'; page: string } | { source: 'search'; page: string };

/** Something about the company a person could say drew them. */
export type Hook = {
  /** What the person ticks: the posting's own words, or a few words their AI found. */
  words: string;
  /**
   * How an answer says it, to the company, after "What stands out to me is" (`inAnswer`): "that
   * you're…" for the posting's sentence "We're…", a list item or their AI's few words as they are.
   */
  said: string;
  /** The words it rests on, as the posting or the page has them. */
  passage: string;
} & HookSource;

/** The most hooks offered from one posting: a short list to tick, not the posting again. */
export const MOST_HOOKS = 6;
/** A sentence's words: shorter says too little, unless it's a line alone, as a list item is. */
const FEWEST_WORDS = 4;
const FEWEST_ITEM_WORDS = 2;
/** Longer is a paragraph's worth. */
const MOST_WORDS = 30;
/** The most words of a part's heading or a line taken as naming the company. */
const NAME_WORDS = 4;

type Kind = 'company' | 'role' | 'legal';

/**
 * What a part is about, by a heading lowercased with the company's name as "<co>", checked in
 * this order: the legal parts, the role's, then the company's own (measured).
 * A heading none of them knows says nothing, and the heading above it decides. "<co>" isn't a
 * word, so the company's patterns end where a word does rather than at a word's edge.
 */
const HEADINGS: readonly (readonly [Kind, RegExp])[] = [
  [
    'legal',
    /\b(?:equal|eeo|accommodations?|inclusion|diversity|belonging|transparency|compensation|salary|privacy|personal data|disclaimer|e-verify|(?<!(?:mission|vision|values?|purpose|culture) )statement|a note on ai|use of ai)\b/,
  ],
  [
    'role',
    /^(?:about (?:you|the (?:role|job|position|opportunity|team|work)|this (?:role|job|position))|responsibilities|requirements|(?:preferred |minimum |basic |bonus )?qualifications|what you(?:'ll| will)\b|you(?:'ll| will| have)\b|in this role|the role|(?:role|job) description|description|overview|your (?:role|expertise|impact|day)|who you are|(?:what|who) we(?:'re| are) looking for|(?:durable )?skills|nice to haves?|a typical day|day to day|the difference you will make|we(?:'d| would) love to hear from you|how you(?:'ll| will)|while it(?:'s| is) not required|exceptional candidates)/,
  ],
  [
    'company',
    /^(?:about (?:us|<co>|the company)|who we are|what we (?:do|build|make)|our (?:mission|vision|values|purpose|culture|story|principles|company|benefits|perks)|why (?:join|work)|life at|working at|(?:what|how) we(?:'ll| will)? (?:offer|take care|support)|benefits|perks|things we care about|the community|<co>|we(?:'re| are)?)(?![a-z0-9])/,
  ],
];

/** A sentence about hiring or the job, not the company. */
export const HIRING =
  /\b(?:looking for|hir(?:e[sd]?|ing)|seeking|interview\w*|this (?:role|position|job)|the (?:role|position)|candidates?|applicants?|apply|join (?:us|our|the team)|recruit\w*)\b/i;
/** A sentence of the legal kind. */
const LEGAL =
  /\b(?:equal opportunity|accommodations?|discriminat\w*|e-verify|privacy|regardless of|protected (?:class|veteran)|national origin|sexual orientation|gender identity|veteran status)\b/i;
/**
 * The pay: never in an answer, as the why card's "The pay" isn't (`withoutPay`). By its words, or
 * an amount: with a currency's sign or code on either side, or so much a year, month or hour.
 */
export const PAY =
  /\b(?:salary|salaries|compensation|bonus(?:es)?|equity|stock|shares|rsus?|wages?|pay (?:range|band|scale)|base pay|401\s?\(?k\)?)\b|\p{Sc}\s?\d|\d\s?\p{Sc}|\b(?:usd|gbp|eur|cad|aud|nzd|chf|inr|sgd)\s?\d|\d\s?(?:usd|gbp|eur|cad|aud|nzd|chf|inr|sgd)\b|\d[\d,.]*\s?k?\s?(?:per|an?|\/)\s?(?:year|yr|annum|month|hour|hr)\b/iu;
/** What isn't a hook however it's worded: a question, an address or a link. */
const NOT_SAID = /\?\s*$|https?:|www\.|@|click here/i;
/**
 * A sentence spoken to someone, the applicant or the company's customers ("your knowledge"): it
 * can't be said back to the company, whoever "you" is.
 */
export const TO_SOMEONE = /\b(?:you|your|yours|yourself|yourselves)\b/i;
/** A sentence asking the reader to do something: "Read our blog…". */
const ASKS = /^(?:read|learn|visit|check|follow|find out|see|discover|explore|watch|click)\b/i;
/** A sentence that leans on the one before it, or opens a list: nothing on its own. */
const NOT_ALONE =
  /^(?:as a result|therefore|thus|hence|that means|this means|that's why|which means|so)\b|:\s*$/i;

/** The words a company uses of itself, as said to it. */
const OURS: Readonly<Record<string, string>> = {
  we: 'you',
  our: 'your',
  ours: 'yours',
  us: 'you',
  ourselves: 'yourselves',
};
/** "We" and "Our" at a sentence's start, and the rest lowercase: "US" is a country. */
const OUR_WORDS = /\b(?:[Ww]e|[Oo]urs?|[Oo]urselves|us)\b/g;

const curly = (text: string) => text.replace(/[‘’]/g, "'");
const wordCount = (text: string) => text.split(/\s+/).filter((word) => word !== '').length;

/** The longest run of words, from the start of some words, that names the company's board. */
function namedAt(words: readonly string[], board: string): number {
  for (let count = Math.min(NAME_WORDS, words.length); count > 0; count -= 1) {
    const name = words
      .slice(0, count)
      .join(' ')
      .replace(/(?:'s)?[^\p{L}\p{N}]*$/u, '');
    if (name !== '' && boardNamedFor(board, name)) return count;
  }
  return 0;
}

/** A heading lowercased, its marks off, with "<co>" for the company's name wherever it is. */
function plainHeading(heading: string, board: string): string {
  const words = curly(heading)
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .replace(/[:.!\s]+$/, '')
    .split(/\s+/);
  const said: string[] = [];
  for (let at = 0; at < words.length;) {
    const named = namedAt(words.slice(at), board);
    said.push(named > 0 ? '<co>' : (words[at] ?? ''));
    at += Math.max(named, 1);
  }
  return said.join(' ');
}

/** What a part is about, by its innermost heading that says. */
function kindOf(headings: readonly string[], board: string): Kind | undefined {
  for (const heading of [...headings].reverse()) {
    const said = plainHeading(heading, board);
    const found = HEADINGS.find(([, pattern]) => pattern.test(said));
    if (found !== undefined) return found[0];
  }
  return undefined;
}

/** A line's sentences, each without the marks a list puts before it (a currency's sign stays). */
const sentencesOf = (line: string): string[] =>
  line
    .replace(/^[^\p{L}\p{N}\p{Sc}"“'‘(]+/u, '')
    .split(/(?<=[.!?])\s+(?=["“'‘(]?[\p{Lu}\p{N}])/u)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence !== '');

/** A sentence as said to the company: its words of itself made "you", "your" and "yours". */
const toThem = (sentence: string): string =>
  sentence.replace(OUR_WORDS, (word) => {
    const swap = OURS[word.toLowerCase()] ?? word;
    return /^\p{Lu}/u.test(word) ? swap.charAt(0).toUpperCase() + swap.slice(1) : swap;
  });

/** A sentence's end: its full stop or exclamation mark, before any closing quote or bracket. */
const ENDS = /[.!](?=["”'’)]*$)/u;

/**
 * Words as they go inside an answer's sentence (DESIGN 6's why card): without a full stop, and with
 * a small first letter unless they start with a name: the company's, a word with capitals of its
 * own ("GitLab", "PTO"), or words that each start with one, acronyms aside ("Family Planning
 * Support", "Paid Time Off (PTO)"). Of the 1,036 hooks measured on 2026-12-04, 67 start "At
 * <company>," and 58 are list items in capitals.
 */
export function inAnswer(words: string, board: string): string {
  const all = curly(words).replace(ENDS, '').split(/\s+/);
  const first = (all[0] ?? '').replace(/^\P{L}+/u, '');
  // Words with small letters, so not an acronym, which says nothing of the rest.
  const cased = all.filter((word) => /\p{Ll}/u.test(word));
  const name =
    namedAt(all, board) > 0 ||
    /\p{Lu}/u.test(first.slice(1)) ||
    (cased.length > 1 && cased.every((word) => /^\P{L}*\p{Lu}/u.test(word)));
  const bare = words.replace(ENDS, '');
  const small = (_: string, marks: string, letter: string) => marks + letter.toLowerCase();
  return name ? bare : bare.replace(/^(\P{L}*)(\p{L})/u, small);
}

/**
 * Whether a sentence is the company's own: "We…", "Our…", "<company>…" or "At <company>, …".
 */
function aboutThem(sentence: string, board: string): boolean {
  const words = curly(sentence).split(/\s+/);
  const first = words[0] ?? '';
  return (
    /^(?:we|our)\b/i.test(first) || namedAt(words.slice(/^at$/i.test(first) ? 1 : 0), board) > 0
  );
}

/**
 * A verb that makes a line a sentence: of being, having and the like, in small letters ("May"
 * is a month), and "’s" only as "is" ("there’s", not "the yard’s").
 */
const A_VERB =
  /\b(?:is|are|was|were|be|been|has|have|had|will|can|could|may|might|should|would|do|does|did)\b|['’](?:re|ve|ll)\b|\b(?:[Ii]t|[Tt]here|[Tt]hat|[Ww]hat|[Hh]ere|[Ww]ho)['’]s\b/;

/**
 * How an answer says a sentence or a list item of the company's after "What stands out to me
 * is": a sentence said to the company after "that" ("that you keep…" for "We
 * keep…"), anything else as it is, each as `inAnswer` has it. A line is a sentence where it has
 * a verb of being or having, or where it ends in a full stop and is one of a paragraph's or the
 * company's own ("We…", "<company> …"); a list item can end in a full stop too ("Flexible
 * hours."), and start with the company's name ("<company> Pro for every team"). Measured on the
 * 1,036 hooks of 2026-12-04: of the 298 lines on their own, two list items without a full stop
 * were sentences ("Employees are covered…"), and ten with one weren't ("Internship dates: …").
 */
function saidOf(sentence: string, board: string, alone: boolean): string {
  const clause =
    A_VERB.test(sentence) || (ENDS.test(sentence) && (!alone || aboutThem(sentence, board)));
  return `${clause ? 'that ' : ''}${inAnswer(toThem(sentence), board)}`;
}

/** A part's hooks, in its order: its sentences that could say why someone wants to work there. */
function hooksIn(part: PostingPart, board: string, intro: boolean): Hook[] {
  return part.lines.flatMap((line) => {
    const sentences = sentencesOf(line);
    return sentences.flatMap((sentence): Hook[] => {
      const count = wordCount(sentence);
      const alone = sentences.length === 1;
      if (count > MOST_WORDS || count < (alone ? FEWEST_ITEM_WORDS : FEWEST_WORDS)) return [];
      const plain = curly(sentence);
      const left = [HIRING, LEGAL, PAY, NOT_SAID, TO_SOMEONE, ASKS, NOT_ALONE];
      if (left.some((pattern) => pattern.test(plain))) return [];
      // Before the first heading, a posting often starts with the role, its duties mentioning
      // "our" customers: only a sentence with the company as its subject is about the company.
      if (intro && !aboutThem(sentence, board)) return [];
      return [
        {
          words: sentence,
          said: saidOf(sentence, board, alone),
          passage: sentence,
          source: 'posting',
        },
      ];
    });
  });
}

/**
 * The hooks in a posting's own words, with no AI (SPEC 4.14): its sentences in the company's own
 * parts, and those before its first heading that speak as the company, leaving out the pay, hiring,
 * the legal kind, questions and links, and what can't be said back to the company: a sentence
 * spoken to someone ("your…"), one asking the reader to do something, and one that leans on the
 * sentence before it. At most `MOST_HOOKS`, taken in turn from each part so one long list of
 * benefits doesn't fill them, each once. `board` is the employer's name on its board, which a
 * heading such as "About <company>" is known by.
 */
export function postingHooks(parts: readonly PostingPart[], board: string): Hook[] {
  const each = parts.flatMap((part) => {
    const kind = kindOf(part.headings, board);
    const intro = part.headings.length === 0;
    return kind === 'company' || (kind === undefined && intro) ? [hooksIn(part, board, intro)] : [];
  });
  const hooks: Hook[] = [];
  const seen = new Set<string>();
  for (
    let turn = 0;
    hooks.length < MOST_HOOKS && each.some((found) => found.length > turn);
    turn += 1
  ) {
    for (const found of each) {
      const hook = found[turn];
      const key = hook?.words.toLowerCase();
      if (hook === undefined || key === undefined || seen.has(key)) continue;
      seen.add(key);
      hooks.push(hook);
    }
  }
  return hooks.slice(0, MOST_HOOKS);
}

/** Words as a name: no possessive, and none of the marks around them. */
const asName = (words: readonly string[]) =>
  words
    .join(' ')
    .replace(/(?:['’]s)?[^\p{L}\p{N}]*$/u, '')
    .replace(/^[^\p{L}\p{N}]+/u, '');

/**
 * The company's name as its posting writes it, for a web search for it and the question that
 * offers one (SPEC 4.14): the fewest words that name its board, then, in a line, the capitalised
 * words after them that are still its name ("Northwind Freight", where the board is "northwind",
 * not "Northwind is hiring"), as written. Not in a heading, whose every word may have a capital
 * ("Northwind Benefits"), so a name in a line comes first. The first with a capital where one has
 * it, as a lowercase line isn't how they write it. None where the posting never names it: a name
 * guessed from the board may be someone else's.
 */
export function postingName(parts: readonly PostingPart[], board: string): string | undefined {
  const names = (words: readonly string[]) => {
    const name = asName(words.map(curly));
    return name !== '' && boardNamedFor(board, name);
  };
  /** Each name in one text, with the capitalised words after it where `extend`. */
  const namedIn = (text: string, extend: boolean): string[] => {
    const words = text.split(/\s+/).filter((word) => word !== '');
    const found: string[] = [];
    for (let at = 0; at < words.length; at += 1) {
      let count = 1;
      while (
        count <= NAME_WORDS &&
        at + count <= words.length &&
        !names(words.slice(at, at + count))
      )
        count += 1;
      // Not from a word it names the board without ("the"): the name starts at the next.
      if (count > NAME_WORDS || at + count > words.length) continue;
      if (count > 1 && names(words.slice(at + 1, at + count))) continue;
      while (
        extend &&
        count < NAME_WORDS &&
        !/[.,;:!?)]$/.test(words[at + count - 1] ?? '') &&
        /^\p{Lu}/u.test(words[at + count] ?? '') &&
        names(words.slice(at, at + count + 1))
      )
        count += 1;
      found.push(asName(words.slice(at, at + count)));
      at += count - 1;
    }
    return found;
  };
  const found = [
    ...parts.flatMap(({ lines }) => lines.flatMap((line) => namedIn(line, true))),
    ...parts.flatMap(({ headings }) => headings.flatMap((heading) => namedIn(heading, false))),
  ];
  return found.find((name) => /^\p{Lu}/u.test(name)) ?? found[0];
}
