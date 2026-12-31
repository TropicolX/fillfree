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
  '(?:more|fewer|better|less|faster) [^,.;]{0,40}than [^,.;]{1,30} (?:did|was|were|had|could)(?=[,.])',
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
  '(?:more|better|faster|higher|fewer) [^,.;]{0,40}than',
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
const LESSON = any(
  'taught me',
  'lessons?',
  'I(?:’ve)? learn(?:ed|t) (?:that|how|to)',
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

const wordCount = (text: string) => text.trim().split(/\s+/u).length;

/** Whether the lengths run so close that nobody typed them: four words between any two. */
const allOneLength = (lengths: readonly number[]): boolean =>
  lengths.length >= 4 && Math.max(...lengths) - Math.min(...lengths) <= 4;

/** The words as compared: one kind of apostrophe, as an AI's answer and a person's may differ. */
const curled = (text: string) => text.replace(/['‘]/gu, '’');

/**
 * The habits an answer shows, each once, with the words that show it. `theirs` is what the person
 * gave for it: a turn of phrase, a lesson or a boast in their own words is theirs to keep.
 */
export function habitsIn(answer: string, theirs = ''): HabitFound[] {
  const sentences = sentencesOf(curled(answer)).map(({ words }) => words);
  const [first = ''] = sentences;
  const last = sentences.at(-1) ?? '';
  const said = curled(theirs).toLowerCase();
  const isTheirs = (words: string) => said.includes(words.trim().toLowerCase());
  const found: HabitFound[] = [];
  const add = (habit: Habit, words: string | undefined) => {
    if (words !== undefined && !isTheirs(words)) found.push({ habit, words: words.trim() });
  };
  const firstOf = (pattern: RegExp) =>
    sentences.map((words) => pattern.exec(words)?.[0]).find((words) => words !== undefined);

  add('an opening made to impress', OPENING.exec(first)?.[0]);
  const twists = sentences.flatMap((words) => TWIST.exec(words)?.[0] ?? []);
  if (twists.length >= 2 && twists.length * 2 >= sentences.length) {
    add('a twist in every sentence', twists.join(' / '));
  }
  add('three matched actions', firstOf(THREE));
  if (WENT_WRONG.test(answer)) add('a boast in an apology', firstOf(BOAST));
  add(
    'a neat last line',
    (CLOSER.exec(last) ?? (sentences.length > 1 ? TWIST.exec(last) : null))?.[0],
  );
  add('a lesson', firstOf(LESSON));
  add('not this but that', firstOf(NOT_THIS));
  add('words of an advert', firstOf(ADVERT));
  add('written punctuation', firstOf(/—|;|(?<!\d):(?!\d)| [-–] /u));
  if (allOneLength(sentences.map(wordCount)))
    found.push({ habit: 'sentences all one length', words: '' });
  return found;
}

/** What an answer's habits cost it, for choosing between versions. */
export const habitsCost = (found: readonly HabitFound[]): number =>
  found.reduce((sum, { habit }) => sum + COST[habit], 0);

/** Whether an answer's habits give it away. */
export const readsAsMachine = (found: readonly HabitFound[]): boolean =>
  habitsCost(found) >= TOO_MUCH;
