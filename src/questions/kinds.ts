import { asksWorkWithout, NEVER_GUESSED_ASKED, NEVER_GUESSED_ELSEWHERE } from '../engine/classify';
import { asksHowHeard } from './heard';
import type { QuestionKind } from './kind-names';
import { AFTER_THE_TABLE_ELSEWHERE, KINDS_ELSEWHERE } from './kinds-languages';
import { LEVEL_ASKED } from './level';

export { QUESTION_KINDS, type QuestionKind } from './kind-names';

/**
 * How a kind is asked: each way of wording it as a pattern of its own, as the field classifier's
 * tables are, so a new wording is a line added. `kinds.test.ts` holds every wording to a question
 * it sorts, and runs the whole set, so a line added can't change another question's kind unseen.
 * The other languages' wordings are in `kinds-languages.ts`, tried with English's kind by kind.
 */
type Asked = readonly [kind: QuestionKind, wordings: readonly RegExp[]];

/**
 * The kinds in the order they're tried, the first with a wording in the question being its kind.
 * A story comes before the rest, since one is often asked with their words ("tell us about a time
 * you had to decide why"); a skill check before how they work, since both start "how would you".
 * Sensitive questions are tried after those two and before the rest, from the classifier's own
 * table (`kindFromWording`).
 */
/**
 * Wordings that can also ask a sensitive fact, as a yes or no ("Have you ever failed a drug
 * test?"), an account ("Please explain the gap in your employment"), something they did ("Describe
 * a criminal conviction you received.") or a level ("How familiar are you with
 * security clearance procedures?"): tried only after the never-guessed table, where the rest of
 * their kind's wordings go before it.
 */
const HAVE_YOU_EVER =
  /\bhave you ever (had to|been in|faced|dealt with|disagreed|failed|made a mistake|turned)\b/;
const EXPLAIN = /\bexplain (how|what|the)\b/;
/**
 * Something they did at work, named first: "Describe a migration you led." By a verb of doing, not
 * any in the past: an accommodation they needed or a gap they took between jobs may be theirs
 * alone (SPEC 2.4), and a question sorted here never goes to the model.
 */
const DESCRIBE_DONE =
  /^(please )?describe (a|an) [^.?]*?\b(that |which )?you (led|built|ran|drove|shipped|launched|handled|solved|framed|fixed|designed|delivered|owned|managed|moved|created|started|founded|improved|changed|resolved|made|faced|overcame|won|grew)\b/;
const AFTER_THE_TABLE: readonly RegExp[] = [
  HAVE_YOU_EVER,
  EXPLAIN,
  DESCRIBE_DONE,
  ...LEVEL_ASKED,
  ...AFTER_THE_TABLE_ELSEWHERE,
];

export const KINDS_ASKED: readonly Asked[] = [
  [
    'a-time-when',
    [
      /\b(tell|share with|walk) (us|me)( through| about)? (a|an|one) (time|situation|moment|occasion|instance|project)\b/,
      /\b(describe|share|recall|walk (us|me) through) (a|an|one) (time|situation|moment|occasion|instance|project)\b/,
      /\b(a|one) (time|situation|occasion|moment) (when|where|that|in which|you)\b/,
      /\bgive (us |me )?(an|one|a specific) example\b/,
      HAVE_YOU_EVER,
      /\b(proudest|most proud|accomplishment|achievement)\b/,
      /\bwhat (is|was|'s) the (hardest|toughest|biggest|most (challenging|difficult|complex)) \w+ you\b/,
      DESCRIBE_DONE,
    ],
  ],
  [
    'skill-check',
    [
      /\bhow would you (design|build|implement|architect|solve|test|debug|scale|estimate|model)\b/,
      EXPLAIN,
      /\bwhat('s| is) the difference between\b/,
      /\bwrite (a|an|some) (function|query|program|script|test)\b/,
      /\b(coding|technical|take[- ]home) (exercise|challenge|question|task|test)\b/,
      // Their level with a skill ("How proficient are you in Icelandic?"), for the skill check's
      // card (`level.ts`).
      ...LEVEL_ASKED,
    ],
  ],
  [
    'why',
    [
      /\bwhy (do|did|would) you (want|wish|like|apply|choose|consider)\b/,
      /\bwhy (are|were) you (interested|applying|excited|drawn)\b/,
      /\bwhy (this|our|the) (company|role|position|team|job|organi[sz]ation|mission|industry)\b/,
      /\bwhat (excites|interests|attracts|draws|motivates|appeals to) you\b/,
      /\bwhat (makes|made) you (want|apply|interested|choose)\b/,
      /\bwhat are you looking for\b/,
      /\binterest(ed)? in (this|the|our) (role|position|company|job|team)\b/,
      /^why [^?]{1,40}\?$/,
    ],
  ],
  [
    'how-you-work',
    [
      /\bhow do you (approach|handle|prioriti[sz]e|manage|deal|work|stay|keep|go about|balance|organi[sz]e|give|receive|measure|decide|communicate|learn|make)\b/,
      /\bhow would you approach\b/,
      /\bwhat('s| is) your (approach|process|philosophy|method)\b/,
      /\b(working|work|management|leadership|communication) style\b/,
      /\bideal (team|manager|work(ing)? environment|culture|day)\b/,
      /\bfirst (30|60|90|thirty|sixty|ninety) days\b/,
      /\bthe way you (approach|do|organi[sz]e|plan) (your )?(work|job|day)\b/,
    ],
  ],
  [
    'opinion',
    [
      /\bwhat do you think (about|of|is)\b/,
      /\bwhat('s| is) your (view|opinion|take|perspective|stance)\b/,
      /\bif you could (change|improve|build|fix|add)\b/,
      /\bwhat would you (change|improve)\b/,
      /\bdo you (agree|believe|think)\b/,
      /\b(favou?rite|admire)\b.*\b(product|app|tool|company|feature|book|design|website)\b/,
    ],
  ],
  [
    'about-you',
    [
      /\btell (us|me) (a little |a bit |more )?about (yourself|you)\b/,
      /\b(describe|introduce) yourself\b/,
      /\bhow would (your|others|colleagues|friends|teammates|a manager)\b.*\bdescribe you\b/,
      /\b(strengths|hobbies|passions|fun fact)\b/,
      /\banything else\b/,
      /\bwhat makes you (unique|stand out|a (good|great|strong) (fit|candidate))\b/,
      /\badditional information\b/,
      /\bwhat should we know\b/,
      // Their studies, in their words.
      /\bdescribe your (phd|masters?|master's|doctoral|undergraduate|graduate|degree|research|thesis|dissertation|program(me)?|studies)\b/,
    ],
  ],
  [
    'factual',
    [
      /\bhow many years\b/,
      /\byears of (experience|professional)\b/,
      /^(do|are|have|will|can|would|did|is) you\b/,
      /\b(languages? do you speak|proficien(t|cy) in|certifi(ed|cation)s?)\b/,
      /\bwhere (are you|do you live|are you based)\b/,
      /\bwhat (city|town|country) (are you|do you live)\b/,
      /\bwhere (do|will|would) you (intend to |plan to )?work\b/,
      /\bwhich (of the following|office|location|team)\b/,
      // What the profile holds, asked as a question of its own.
      /^current (company|employer|title|job title|role|position)\b/,
      /\b(gpa|grade point average)\b/,
      /\bgraduat(e|ion) (date|year|timeline)\b/,
    ],
  ],
];

/** Each kind's wordings in every language read so far: English's, then the others'. */
const WORDINGS: readonly Asked[] = KINDS_ASKED.map(([kind, wordings]) => [
  kind,
  [...wordings, ...KINDS_ELSEWHERE.filter(([each]) => each === kind).flatMap(([, more]) => more)],
]);

/** The words a question is read in: lower case, its spaces run together, no mark of a required field. */
const plain = (question: string) =>
  question
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\s*\*$/, '');

/**
 * The kind of a question from its wording, with no model asked (SPEC 4.14: "Code sorts most
 * questions from their wording"). Where the wording doesn't say, nothing: the model sorts those,
 * in the request that suggests their tap options.
 */
export function kindFromWording(question: string): QuestionKind | undefined {
  const words = plain(question);
  const asked = (kind: QuestionKind) =>
    WORDINGS.some(
      ([each, wordings]) =>
        each === kind &&
        wordings.some((wording) => !AFTER_THE_TABLE.includes(wording) && wording.test(words)),
    );
  // A story or a skill check first, by the wordings that never ask a sensitive fact, while the
  // classifier's table, written for a field's short label, finds one in "a time you used AI on
  // this" or "a compensation planning tool". The field the question is asked in
  // is still classified on its own, which keeps a never-guessed one from any model.
  if (asked('a-time-when')) return 'a-time-when';
  if (asked('skill-check')) return 'skill-check';
  if (
    asksWorkWithout(words) ||
    [...NEVER_GUESSED_ASKED, ...NEVER_GUESSED_ELSEWHERE].some(([, wordings]) =>
      wordings.some((wording) => wording.test(words)),
    )
  ) {
    return 'sensitive';
  }
  // Where they found the job is a fact, answered from where fillfree found it.
  if (asksHowHeard(words)) return 'factual';
  return WORDINGS.find(([, wordings]) => wordings.some((wording) => wording.test(words)))?.[0];
}
