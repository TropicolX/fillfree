import { CLAIMS } from '../questions/facts';
import { ROLE_WORDS } from './people';
import { sentencesOf, type Sentence } from './tell-tales';

/*
 * Claim strength (SPEC 4.14: "I helped" never becomes "I led"; 2.4's traceability check covers
 * verbs, not just facts): a draft's sentence that says they did more than they told fillfree.
 */

/**
 * Whether a sentence has them doing something: "I" or "we". Not "us" or "my", as "the skipper led
 * us home" and "my manager ran it" are no claims of theirs.
 */
const OF_THEM = /\bI\b|\b[Ww]e\b/;

/**
 * What comes before a claim's word where it's an aim, not something they did: "I'd like to lead",
 * "I would gladly run", "keen to help build". One word may come between. Not "the chance to", as
 * "I had the chance to lead" says they did.
 */
const AIM =
  /(?:\b(?:want|wants|wanted|like|love|hope|hoping|aim|aiming|plan|planning|keen|eager|excited|ready|forward)\s+to|\b(?:would|will|could|might|can|shall|should)|['’](?:d|ll))\s+(?:[\w'’]+\s+)?$/i;

/** A claim's word as something done: after "I'd" it's "I had", as in "I'd led it before". */
const DONE = /^(?:\w+ed|led|ran|built|drove|driven|oversaw|overseen)$/i;

/** Someone's title or what's theirs, where "my" or "our" comes before: "my manager", "in my head". */
const BELONGS = /^(?:own|head|leader|manager|owner|director|founder|supervisor)$/i;
const POSSESSIVE = /\b(?:my|our|their|his|her|its|your)\s+(?:[\w'’-]+\s+)?$/i;

/**
 * Somebody else right before the word, who then did it: "my manager ran it", "the tannoy that ran
 * all night". Only somebody, by who they are to them: any other words there may be when it was or
 * what it was done to ("within a year ran it", "I got the ramp built"), which leaves it theirs. So
 * does somebody after "with" or "got": "with my team built it". Only of a word that's something
 * done, too, as "the night lead" may be them.
 */
const ELSE = new RegExp(
  String.raw`(?<!\p{L})(?<!(?<!\p{L})(?:in|at|by|for|with|from|on|through|under|after(?=\s+that)|got|get|had|have)\s+)(?:it|he|she|they|you|who|which|that|(?<!(?<!\p{L})as\s+)(?:the|an?|my|our|their|his|her|another)\s+(?:[\p{L}-]+\s+){0,2}(?:${ROLE_WORDS}|team|crew|company)s?)\s+(?:\p{L}+ly\s+)?$`,
  'iu',
);
/** ... or a name, past a sentence's first word: "how Kelpline runs its ramps". A month is when. */
const NAMED =
  /\p{L},?\s+(?!(?:January|February|March|April|May|June|July|August|September|October|November|December|Christmas|Easter|\p{L}+day)\s)(?<!(?<!\p{L})(?:[Ii]n|[Aa]t|[Bb]y|[Ff]or|[Ww]ith|[Ff]rom|[Oo]n|[Uu]nder)\s+(?:\p{Lu}[\p{L}’'-]*\s+)*)\p{Lu}\p{Ll}[\p{L}’'-]*\s+(?:\p{Ll}+ly\s+)?$/u;
/**
 * "Who" or "that" which is them: "I was the one who led it", "I’m someone who built it", "we were
 * the ones who ran it", "I was one of the people who led it", "proud to be the one who led it".
 */
const THEMSELVES =
  /\b(?:to\s+be|(?:I|we)(?:['’](?:m|re)|(?:['’]ve|\s+have)?\s+(?:(?:also|often|always|\p{L}+ly)\s+)?(?:was|were|am|are|been|became)))\s+(?:(?:also|often|always|\p{L}+ly)\s+)?(?:one\s+of\s+)?(?:(?:the|an?)\s+)?(?:[\p{L}-]+\s+){1,2}(?:who|that)\s+(?:\p{L}+ly\s+)?$/iu;
/** ... or them, said another way: "as someone who built it, I …", "it was me who led it". */
const AS_THEM =
  /(?:\bas\s+(?:someone|somebody|one|(?:the|an?)\s+(?:[\p{L}-]+\s+)?[\p{L}-]+)|\bit\s+was\s+(?:me|I|us|we))\s+(?:who|that)\s+(?:\p{L}+ly\s+)?$/iu;
/** Them beside somebody else, where a clause starts: "me and my mate built it". */
const BESIDE =
  /(?:^|[^\p{L}\s]\s*|\b(?:so|then|when|where|while|but)\s+)(?:I|me)\s+and\s+(?:[\p{L}’'-]+\s+){1,3}$/iu;
/** A thing going, where nothing is run and it isn't they who ran: "the ferry actually ran." */
const RAN = /^ran$/i;
const THEY_RAN =
  /(?:\b(?:I|we)(?:['’](?:ve|d))?|,|\b(?:and|or|but|then))\s+(?:(?:also|both|all|then|once|just|even|still|often|always|not\s+only|have|had|\p{L}+ly)\s+)*$/iu;
const GOING =
  /^\s*(?:$|[^\s\p{L}]|(?:on|in|at|for|from|until|through|without|fine|well|smoothly|again|all\s+(?:day|night|morning|afternoon|evening|week|weekend|month|year|summer|winter|season|the\s+time)|as|and|but|so)(?!\p{L}))/iu;
const DOES =
  /^(?:runs|leads|manages|owns|heads|directs|builds|creates|launches|designs|drives|oversees|supervises)$/i;

/** A claim's word, then what follows it where it claims nothing: "ran into a storm". */
const NOT_CLAIMS: readonly (readonly [RegExp, RegExp])[] = [
  // A cause: "which led to a calm crossing".
  [/^led$/i, /^\s+to\b/i],
  // Trouble met, or time: "ran into a storm", "we ran out of fuel", "it ran late".
  [/^(?:ran|run|runs|running)$/i, /^\s+(?:into|out|over|late|across|short|low|away)\b/i],
  // Getting there: "I managed to help the mate".
  [/^manag(?:e|ed|es|ing)$/i, /^\s+to\b/i],
  // A way gone: "I headed home", "we drove to the harbour".
  [/^head(?:ed|s|ing)?$/i, /^\s+(?:to|for|home|back|off|out|into)\b/i],
  [/^(?:drove|drive|drives|driving|driven)$/i, /^\s+(?:to|home|back|off|into)\b/i],
];

/** Whether a claim's word, `said` at `at` in `words`, claims nothing: an aim, someone else's, … */
function claimsNothing(words: string, said: string, at: number): boolean {
  // On its own line: what they gave has a line for each thing, with no full stop at the end of most.
  const before = words.slice(words.lastIndexOf('\n', at - 1) + 1, at);
  if (AIM.test(before) && !DONE.test(said)) return true;
  if (BELONGS.test(said) && POSSESSIVE.test(before)) return true;
  if (
    (DONE.test(said) || DOES.test(said)) &&
    !THEMSELVES.test(before) &&
    !AS_THEM.test(before) &&
    !BESIDE.test(before) &&
    (ELSE.test(before) || NAMED.test(before))
  )
    return true;
  const after = words.slice(at + said.length);
  if (RAN.test(said) && !THEY_RAN.test(before) && GOING.test(after)) return true;
  return NOT_CLAIMS.some(([word, next]) => word.test(said) && next.test(after));
}

/** Where some words make a claim, each as they say it, read the same way in a draft and theirs. */
const claimsBy = (words: string, claim: RegExp) =>
  [...words.matchAll(new RegExp(claim.source, 'gi'))].filter(
    (one) => !claimsNothing(words, one[0], one.index),
  );

/** "On my own" with nothing of theirs after it, as "on my own time" and "on my own boat" have. */
const ALONE =
  /\bon my own(?=\s*(?:$|[^\s\p{L}])|\s+(?:and|but|or|so|for|in|at|on|with|when|while|after|before|since|until|because|once|as|to|from|the|a|this|that)\b)/gimu;

/** Their words, where "on my own" is said as the claim it is: "by myself". */
const asClaimed = (theirs: string) => theirs.replace(ALONE, 'by myself');

/**
 * The claims some words make that `theirs` never does, as the words say them: "led". Where the
 * words aim at it ("I'd like to lead") or say something else ("which led to"), it's no claim, in
 * theirs as in the words: "which led to" of theirs is no "I led".
 */
export const claimsIn = (words: string, theirs: string): string[] =>
  CLAIMS.flatMap((claim) => {
    if (claimsBy(asClaimed(theirs), claim).length > 0) return [];
    const [found] = claimsBy(words, claim);
    return found === undefined ? [] : [found[0]];
  });

/** The claims a sentence makes of them that what they gave never does: none without "I" or "we". */
export const claimsOf = (sentence: string, theirs: string): string[] =>
  OF_THEM.test(sentence) ? claimsIn(sentence, theirs) : [];

/** The sentences of a draft that claim more of them than what they gave. */
export const claiming = (draft: string, theirs: string): Sentence[] =>
  sentencesOf(draft).filter(({ words }) => claimsOf(words, theirs).length > 0);
