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

/** Someone's title or what's theirs, where "my" or "our" comes before: "my manager", "in my own way". */
const BELONGS = /^(?:own|leader|manager|owner|director|founder|supervisor)$/i;
const POSSESSIVE = /\b(?:my|our|their|his|her|its|your)\s+(?:[\w'’-]+\s+)?$/i;

/** A head that's no title: "in my head", but not "their head chef" nor "our head of design". */
const IN_MIND =
  /\b(?:in|inside|on|over|above|through|round|around|off|from|out of)\s+(?:my|our|their|his|her|your)\s+$/i;

/*
 * Somebody else, who then did it: "my manager ran it". Only where they're plainly who the clause is
 * about, as a claim that's missed is one a draft may make, and one that's theirs and taken for
 * another's has a true answer turned down. So only somebody, by who they are to them, and only
 * where a clause starts: "within a year ran it", "with my team built it", "reporting to the director
 * led it" and "I got the ramp built" are all still theirs.
 */

/** Where a clause starts, by what comes right before it: a mark, or a word that joins one on. */
const STARTS = String.raw`(?:^\s*|[^\p{L}\p{N}\s’'-]\s*|(?<!\p{L})(?:and|but|or|so|then|because|(?:as|when|while)(?=\s+my\s+(?!own\s))|that|how|why|if|where|since|after|before|until|though|although|like|liked|glad|proud|pleased|happy|sure|heard|hear|know|knew|think|thought|say|said|saw|see|time|day|way)\s+)`;
/**
 * What may come between who did it and the word: "he quietly built it", "she’d also led it". Not
 * "then", which starts the next thing they did: "I planned it then built it".
 */
const BETWEEN = String.raw`(?:['’]d)?\s+(?:(?:had|has|have|also|just|always|often|never|\p{L}+ly)\s+){0,2}$`;
const somebody = (who: string, whose = 'the|an?|my|our|their|his|her|another') =>
  String.raw`(?:${whose})\s+(?:[\p{L}-]+\s+){0,2}(?:${who})s?`;
const GROUP = 'team|crew|company';
/** Them, right before "the manager who led it": "I was", "I’d been", "as", "one of". */
const THEY_ARE = String.raw`(?:(?<!\p{L})(?:I|we)(?:['’](?:m|re)|(?:['’](?:ve|d))?\s+(?:(?:have|had|also|always|often|ended|up|\p{L}+ly)\s+)*(?:was|were|am|are|been|being|became|become))|(?<!\p{L})(?:being|to\s+be|as|one\s+of|among|made(?:\s+(?:me|us))?|promoted\s+to|(?:call|consider|see|made)\s+myself|(?:grew|grown|turned|developed)\s+into|remain(?:ed)?|role\s+of))\s+(?:(?:also|often|always|still|now|once|then|not\s+(?:just|only)|\p{L}+ly)\s+)?`;
/**
 * ... or further back, before a second thing they are: "I’m Femi, a designer who built it", but not
 * after how they were: "I was nervous, and a colleague who led it helped".
 */
const FIRST_THING = String.raw`(?=(?:(?:both|first|once|now|also|still|\p{L}+ly)\s+){0,2}(?:an?|the|my|our|their)\s|[\p{L}’'-]+(?:\s+[\p{L}’'-]+){0,2},\s+an?\s)`;
const ALSO_ARE = String.raw`(?<!\p{L})I(?:['’]m|\s+(?:am|was)|(?:['’]ve|\s+have)\s+been)\s+${FIRST_THING}(?:(?!(?:with|by|to|for|of|under|beside|alongside|helped|told|taught|asked)\s)[\p{L}’'-]+,?\s+){0,6}(?:[\p{L}’'-]+,|and|but|then|later)\s+(?=an?\s)`;
/** ... or after "I’m", whatever comes first: "I’m Femi Pike from Kelpwick – a nurse who ran it". */
const I_AM = String.raw`(?<!\p{L})I(?:['’]m|\s+am)\s+(?:(?!(?:I|had|have|with|to|under|beside|alongside|helped|told|taught|asked|glad|grateful|thankful|lucky|happy|(?:of|by|for|from)\s+(?:an?|the|my|our|their|his|her))\s)[\p{L}\p{N}’'-]+,?\s+){0,8}(?:[\p{L}\p{N}’'-]+\s*[,:(–—-]|[(–—-]|and|but|then|later)\s*(?:(?:now|also)\s+)?(?=an?\s)`;
const anybody = (who: string, that: string) =>
  String.raw`(?<!\p{L})(?<!${THEY_ARE})(?<!${ALSO_ARE})(?<!${I_AM})${who},?\s+(?:${that})`;

/** Somebody by a pronoun, but not what they had done: "I got it built". "Which" is never them. */
const PRONOUN = String.raw`(?<!\p{L})(?:(?<!(?:gets?|got|getting|had|have|having|with)\s+)(?:it|he|she|they|you)|which)`;
/** A person by who they are to them, or a team that isn't theirs: "another company built it". */
const PERSON = `(?:${somebody(ROLE_WORDS)}|${somebody(GROUP, 'their|his|her|another')})`;
const ELSE = new RegExp(
  String.raw`(?:${PRONOUN}|${STARTS}${PERSON}|${anybody(PERSON, 'who|that|which')})${BETWEEN}`,
  'iu',
);
/** ... or what somebody by a pronoun was at: "the pages they were building". */
const AT_IT = new RegExp(
  String.raw`(?<!\p{L})(?:he|she|they|you)(?:['’](?:s|re)|\s+(?:was|were|is|are))\s+(?:(?:also|still|always|just|\p{L}+ly)\s+)?$`,
  'iu',
);
/** ... or their team, whose doing is "ours": "we built it" says no more than "our team built it". */
const OUR_TEAM = somebody(GROUP, 'the|an?|my|our');
const TEAM = new RegExp(
  String.raw`(?:${STARTS}${OUR_TEAM}|${anybody(OUR_TEAM, 'that|which')})${BETWEEN}`,
  'iu',
);
/** ... or a name, past a sentence's first word: "how Kelpline runs its ramps". A month is when. */
const NAMED =
  /(?:[\p{L}\p{N}][,;:]|(?<!\p{L})(?:and|but|so|then|because|when|while|that|how|why|if|where|glad|proud|heard|hear|know|knew|think|thought|say|said|saw|see|time))\s+(?!(?:January|February|March|April|May|June|July|August|September|October|November|December|Christmas|Easter|Also|Then|Later|\p{L}+day|\p{L}{5,}ly)\s)\p{Lu}\p{Ll}[\p{L}’'-]*(?:['’]d)?\s+(?:(?:had|has|have|also|\p{Ll}+ly)\s+){0,2}$/u;
/** "We", with a word or two before what they did: "we then built it", "we’ve also run it". */
const WE = /(?<!\p{L})we(?:['’](?:ve|d))?\s+(?:(?!I(?:['’]\p{L}+)?\s)[\p{L}’'-]+\s+){0,2}$/iu;
/** Them beside somebody else, where a clause starts: "me and my mate built it", "me, Sam and Bo". */
const BESIDE =
  /(?:^|[^\p{L}\s]\s*|(?<!\p{L})(?:so|then|when|where|while|but|both|and|that|what|which|because|as|after|before|since|\d{4}|(?:the|an?|this|that|our|my)\s+[\p{L}-]+|(?:last|this|that|one|next)\s+\p{L}+)\s+)(?:I|me|myself)(?:\s+and|,(?:\s+[\p{L}’'-]+){1,3}(?:,(?:\s+[\p{L}’'-]+){1,3})*,?\s+and)\s+(?:(?!(?:but|while|when|as|so|because|then|that|who|which|(?:help|watch|work|plan|start|learn|train)ed)\s)[\p{L}’'-]+\s+){1,5}$/iu;
/** Them, by what comes after: "a small team led by me". */
const BY_THEM = /^\s+(?:\p{L}+ly\s+)?by\s+(?:me|us|myself)(?!\p{L})/iu;
/** A thing going, where nothing is run and it isn't they who ran: "the ferry actually ran." */
const RAN = /^ran$/i;
const THEY_RAN =
  /(?:^\s*|[^\p{L}\p{N}\s]\s*|\b(?:(?:I|we)(?:['’](?:ve|d))?|and|or|but|then)\s+)(?:(?:also|both|all|then|once|just|even|still|often|always|later|soon|first|sometimes|never|myself|not\s+only|have|had|\p{L}+ly)\s+)*$/iu;
const GOING =
  /^\s*(?:$|[.,;:!?…)\]”’"]|(?:on|in|at(?!\s+(?:least|most)\b)|for|from|until|through|without|fine|well|smoothly|again|all\s+(?:day|night|morning|afternoon|evening|week|weekend|month|year|summer|winter|season|the\s+time)|as|and(?!\s+(?:\p{L}+ed|led|built|kept|set|grew|made|wrote|sold)(?!\p{L}))|but|so)(?![\p{L}-]))/iu;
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

/**
 * Whether a claim's word, `said` at `at` in `words`, claims nothing: an aim, someone else's, …
 * Their team's doing is someone else's to "I", and not to "we" (`isOurs`).
 */
function claimsNothing(words: string, said: string, at: number, isOurs: boolean): boolean {
  // On its own line: what they gave has a line for each thing, with no full stop at the end of most.
  const before = words.slice(words.lastIndexOf('\n', at - 1) + 1, at);
  if (AIM.test(before) && !DONE.test(said)) return true;
  const after = words.slice(at + said.length);
  if (BELONGS.test(said) && POSSESSIVE.test(before)) return true;
  if (/^head$/i.test(said) && IN_MIND.test(before)) return true;
  if (
    (DONE.test(said) || DOES.test(said)) &&
    !BESIDE.test(before) &&
    !BY_THEM.test(after) &&
    (ELSE.test(before) || NAMED.test(before) || (!isOurs && TEAM.test(before)))
  )
    return true;
  if (/ing$/iu.test(said) && AT_IT.test(before)) return true;
  if (RAN.test(said) && !BESIDE.test(before) && !THEY_RAN.test(before) && GOING.test(after))
    return true;
  return NOT_CLAIMS.some(([word, next]) => word.test(said) && next.test(after));
}

/** Where some words make a claim, each as they say it, read the same way in a draft and theirs. */
const claimsBy = (words: string, claim: RegExp, isOurs = false) =>
  [...words.matchAll(new RegExp(claim.source, 'gi'))].filter(
    (one) => !claimsNothing(words, one[0], one.index, isOurs),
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
    const isOurs = claimsBy(theirs, claim, true).length > 0;
    const found = claimsBy(words, claim).find(
      ({ index }) => !(isOurs && WE.test(words.slice(0, index))),
    );
    return found === undefined ? [] : [found[0]];
  });

/** The claims a sentence makes of them that what they gave never does: none without "I" or "we". */
export const claimsOf = (sentence: string, theirs: string): string[] =>
  OF_THEM.test(sentence) ? claimsIn(sentence, theirs) : [];

/** The sentences of a draft that claim more of them than what they gave. */
export const claiming = (draft: string, theirs: string): Sentence[] =>
  sentencesOf(draft).filter(({ words }) => claimsOf(words, theirs).length > 0);
