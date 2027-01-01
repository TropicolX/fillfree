import { sentencesOf } from './tell-tales';

/*
 * The habits that give an AI's answer away as a whole (SPEC 4.14, "Three versions come back in one
 * request"): where `tell-tales.ts` finds a phrase to rewrite in one sentence, these are how an
 * answer is told, so an answer with too many of them isn't mended, it's turned down. They're of
 * English; an answer in another language is held to its lengths and its dashes alone.
 */

export type Habit =
  /** "I once emailed 400 customers a discount code that didn’t work." */
  | 'an opening made to impress'
  /** A turn at the end of every other sentence: "which turned out to be the only one it worked on". */
  | 'a twist in every sentence'
  /** "I told my manager, sent a working code, and added an apology." */
  | 'three matched actions'
  /** "an apology that got more replies than the offer did" */
  | 'a boast in an apology'
  /** A last line that looks back, sums up or turns: "Now I test from an account that isn’t mine." */
  | 'a neat last line'
  /** "It taught me", "a lesson", "I learned that". */
  | 'a lesson'
  /** "It wasn’t about the code, it was about trust." */
  | 'not this but that'
  /** "Ownership", "stakeholders", "proactive": a job advert's words. */
  | 'words of an advert'
  /** "Because I didn’t want them guessing", "I wanted to be sure": an AI's reason for anything. */
  | 'a stock reason'
  /** A colon, a semicolon or a dash, which nobody types into a form's box. */
  | 'written punctuation'
  /** Every sentence about as long as the last. */
  | 'sentences all one length';

export interface HabitFound {
  habit: Habit;
  /** The words that show it, or the whole sentence. */
  words: string;
}

/** What each habit costs an answer. One alone is something people do too. */
const COST: Readonly<Record<Habit, number>> = {
  'an opening made to impress': 2,
  'a twist in every sentence': 3,
  'three matched actions': 2,
  'a boast in an apology': 3,
  'a neat last line': 3,
  'a lesson': 2,
  'not this but that': 2,
  'words of an advert': 1.5,
  'a stock reason': 1,
  'written punctuation': 1.5,
  'sentences all one length': 1,
};

/** An answer that costs this much reads as a machine's. */
export const TOO_MUCH = 5;

const any = (...patterns: readonly string[]) =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${patterns.join('|')})(?![\\p{L}\\p{N}])`, 'iu');

const OPENING =
  /^(?:I once |Picture |Imagine |It (?:all )?started (?:with|when) |This was about |The (?:one|time|thing) I )/iu;

/** What comes round again at a sentence's end, which one plain fact after another doesn't have. */
const TWIST = any(
  'which turned out to be',
  'the only (?:one|thing|person|place|account)',
  'before [^,.;]{2,30} (?:could|even)(?=[,.])',
  '(?:isn’t|wasn’t|aren’t|weren’t) (?:mine|ours|yours|theirs)',
  '(?:more|fewer|less)(?! than) [^,.;]{1,40}than [^,.;]{1,30} (?:did|was|were|had|could)(?=[,.])',
  'that (?:didn’t|wasn’t|never|couldn’t)(?: \\p{L}+){0,3}(?=[.!?]?$)',
  'only to (?:find|realise|realize|discover|see)',
);

/** What somebody did, by the past of a verb. */
const DID =
  '(?:then )?(?:\\p{L}+ed|told|sent|made|got|ran|took|gave|wrote|found|built|kept|set|put|went|did|met|spoke|called|brought|held|read|led|left|saw|began|drew|cut|chose|taught|swapped)';
const THREE = new RegExp(
  `(?<!\\p{L})(?:I|we) (?:just |also |quickly )?${DID} [^,.;]+, ${DID} [^,.;]+,? and ${DID}(?!\\p{L})`,
  'iu',
);

const WENT_WRONG = any(
  'sorry|apolog\\p{L}+|mistakes?|wrong|complain\\p{L}*|didn’t work|broke|broken|forgot|missed',
);
const BOAST = any(
  '(?:(?:more|fewer)(?! than)|better|faster|higher) [^,.;]{0,40}than',
  '(?:thanked|praised|congratulated|commended) me',
  '(?:were|was) (?:so |really )?impressed',
);

const CLOSER = any(
  'looking back',
  'in hindsight',
  'since then',
  'which is why',
  'worth it',
  'stuck with me',
  'stayed with me',
  'it’s the one I',
  'that’s (?:what|why|when|how)',
  'I’d (?:still|do|pick|rather)',
  'made me (?:think|realise|realize|better)',
  'I(?:’m| am) (?:glad|grateful)',
);
/**
 * What's drawn from a story, by the set phrases it's said in and nothing looser, as a class somebody
 * gave or sat in and being shown how to do something use the same words.
 */
const LESSON = any(
  '(?<!(?:he|she|they|manager|boss|colleague|teacher|friend|mum|mom|dad)(?: had|’d)? )taught me(?! how to )',
  '(?:I|we)(?:’ve|’d| have| had)? learn(?:ed|t) (?:a|an|my|our|some|the|that|this|many)(?: (?:few|good|hard|important|quick|real|tough|useful|valuable|big))? lessons?',
  '(?<!(?:in|during) (?:\\p{L}+ ){1,2})lessons? (?:(?:I|we)(?:’ve| have)? )?(?:learn(?:ed|t)|took (?:from|away))',
  '(?:important|valuable|painful|humbling|expensive|lasting|big|biggest) lessons?',
  'was (?:quite )?a (?:real |hard |tough )?lesson(?=[.,!])',
  'lessons? (?:I|we)(?:’ll never| will never| won’t| will not) forget',
  'lessons? (?:for me|in (?:how(?! to )|not|what|why|when|patience|humility|listening|trust))',
  'the lesson (?:is|was) (?:that|simple|clear|to(?! be))',
  'I(?:’ve)? learn(?:ed|t) (?:that|how (?:important|vital|easily|easy|quickly|hard)|not to|to (?:always|never|ask|be|check|listen|look|say|slow|speak up|trust))',
  'reminded me',
  'realis?z?ed (?:how|the) import\\p{L}+',
);
const NOT_THIS = any(
  '(?:isn’t|wasn’t|not) (?:just|about|only|because) [^.,;]{2,40},? (?:it’s|it was|but)(?= )',
  '(?:instead of|rather than) just',
);
const ADVERT = any(
  'communication|initiative|ownership|proactive(?:ly)?|collaborat\\p{L}+|stakeholders?|ensur(?:e|ed|ing)',
  'leverag\\p{L}+|navigat\\p{L}+|prioriti[sz]\\p{L}+|efficien\\p{L}+|impact(?:s|ful)?|valuable|crucial',
);
const STOCK_REASONS: readonly RegExp[] = [
  any('(?:I|we) (?:just |really )?(?:didn’?t|did not) want'),
  any(
    '(?:I|we)(?:’d| had)? (?:just |really )?want(?:ed)? to (?:be|make) (?:\\p{L}+ )?(?:sure|certain)',
  ),
];

/** What nobody types into a form's box: a colon but not a time's, and a dash but not a range's. */
const MARKS: readonly RegExp[] = [
  /—/u,
  /;/u,
  /:(?=\s|$)/u,
  /(?<!\d(?: ?[ap]m)?) [-–] | [-–] (?!\d)/iu,
];

const wordCount = (text: string) => text.trim().split(/\s+/u).length;

/** Whether the lengths run so close that nobody typed them: four words between any two. */
const allOneLength = (lengths: readonly number[]): boolean =>
  lengths.length >= 4 && Math.max(...lengths) - Math.min(...lengths) <= 4;

/** The words as compared: one kind of apostrophe, as an AI's answer and a person's may differ. */
const curled = (text: string) => text.replace(/['‘]/gu, '’');

export interface HabitsOf {
  /** What the person gave for it: a turn, a lesson or a boast in their own words is theirs. */
  theirs?: string;
  /** Whether it's in English, whose phrases these are. */
  isEnglish?: boolean;
}

/** The habits an answer shows, each once, with the words that show it. */
export function habitsIn(
  answer: string,
  { theirs = '', isEnglish = true }: HabitsOf = {},
): HabitFound[] {
  const text = curled(answer);
  const sentences = sentencesOf(text).map(({ words }) => words);
  const said = curled(theirs);
  const found: HabitFound[] = [];
  const add = (habit: Habit, words: string | undefined) => {
    if (words !== undefined) found.push({ habit, words: words.trim() });
  };
  if (isEnglish) habitsOfPhrase(text, sentences, said.toLowerCase(), add);
  // A mark is theirs where they use it as one: "part-time" has no dash, nor "6:15" a colon.
  const marks = MARKS.filter((mark) => !mark.test(said));
  add(
    'written punctuation',
    marks.map((mark) => mark.exec(text)?.[0]).find((mark) => mark !== undefined),
  );
  if (allOneLength(sentences.map(wordCount))) add('sentences all one length', '');
  return found;
}

/** Those of English: a phrase that's in what they said is passed over for the next one. */
function habitsOfPhrase(
  text: string,
  sentences: readonly string[],
  said: string,
  add: (habit: Habit, words: string | undefined) => void,
): void {
  const inOne = (pattern: RegExp, words: string) =>
    [...words.matchAll(new RegExp(pattern.source, `${pattern.flags}g`))]
      .map(([phrase]) => phrase)
      .find((phrase) => !said.includes(phrase.trim().toLowerCase()));
  const inEach = (pattern: RegExp) =>
    sentences.map((words) => inOne(pattern, words)).filter((words) => words !== undefined);
  const inAny = (pattern: RegExp) => inEach(pattern)[0];

  add('an opening made to impress', inOne(OPENING, sentences[0] ?? ''));
  const twists = inEach(TWIST);
  if (twists.length >= 2 && twists.length * 2 >= sentences.length) {
    add('a twist in every sentence', twists.join(' / '));
  }
  add('three matched actions', inAny(THREE));
  if (WENT_WRONG.test(text)) add('a boast in an apology', inAny(BOAST));
  const last = sentences.at(-1) ?? '';
  add(
    'a neat last line',
    inOne(CLOSER, last) ?? (sentences.length > 1 ? inOne(TWIST, last) : undefined),
  );
  add('a lesson', inAny(LESSON));
  add('not this but that', inAny(NOT_THIS));
  add('words of an advert', inAny(ADVERT));
  // Theirs however they typed it: an answer that tidies “did not” to “didn’t” still says it for them.
  add(
    'a stock reason',
    STOCK_REASONS.filter((reason) => !reason.test(said))
      .map(inAny)
      .find((words) => words !== undefined),
  );
}

/** What an answer's habits cost it, for choosing between versions. */
export const habitsCost = (found: readonly HabitFound[]): number =>
  found.reduce((sum, { habit }) => sum + COST[habit], 0);

/** Whether an answer's habits give it away. */
export const readsAsMachine = (found: readonly HabitFound[]): boolean =>
  habitsCost(found) >= TOO_MUCH;
