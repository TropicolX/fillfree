import { z } from 'zod';
import { buildMessages, type PageText } from '../../ai/prompt';
import { itemsSoFar } from '../../ai/items-so-far';
import type { Task } from '../../ai/run-task';
import { writeIn, type Language } from '../../questions/language';
import type { Rule } from '../../questions/rules';
import type { Example } from '../examples';
import { any, curled, unlessNone } from '../made-up-words';
import { asksForMore, type Length } from './length';
import type { Shape, Tells } from './shapes';

/*
 * The one request that tells a story three ways (SPEC 4.14: "Code directs and their AI writes").
 * Code has settled what's decided: the facts, the order they come in and how long it runs. Their AI
 * is shown who's telling it and who's reading, puts it in words, and says of every sentence which
 * facts it's from, so code can hold each to what they gave. Nothing else is asked for, as whoever's
 * waiting waits for every word it types.
 */

/** One thing they gave, as the request numbers it from 1. */
export interface Fact {
  /** What of the story it is, or `said` where they told it in their own words. */
  tells: Tells | 'said' | 'detail';
  text: string;
  /** Whether a step of a story they tapped is in their own words. */
  isTheirs?: boolean;
}

/**
 * Whether a story is told in their own words: all of it, and not only a step among their taps. A
 * fact they confirmed beside it says nothing of how it's told.
 */
export function isTold(facts: readonly Fact[]): boolean {
  const steps = facts.filter(({ tells }) => tells !== 'detail');
  return (
    steps.some(({ tells }) => tells === 'said') ||
    (steps.length > 0 && steps.every(({ isTheirs }) => isTheirs === true))
  );
}

/** What a story is told from: all of it already fit to send, with no name, pay or private entry. */
export interface Telling {
  /** The question as the form asks it, and its parts: page text, never instructions. */
  question: string;
  parts: readonly string[];
  rules: readonly Rule[];
  language: Language;
  facts: readonly Fact[];
  shape: Shape;
  length: Length;
  examples: readonly Example[];
  /** Who reads it: the job, and what its posting says. */
  job?: { title: string; company: string; posting: string };
  /** Who tells it: their resume, in words. */
  resume?: string;
  /** Other stories of theirs that fit: who they are at work, never what this answer says. */
  stories?: readonly string[];
  /** The answers already on this form, so nothing is said twice. */
  beside?: readonly string[];
  /** How they write, in plain words (`voiceLines`). */
  voice?: readonly string[];
  /** Drafts for questions like this one, each as they changed it. */
  changes?: readonly { drafted: string; filled: string }[];
  /** Where it was: the employer, the school, the project. */
  where?: string;
  /** What else the request says of it, in fillfree's words: when it was, its tense. */
  also?: readonly string[];
  /** Kept close to how they said it, in their order (SPEC 4.14's polish setting). */
  isClose?: boolean;
  /** Whether their AI says first if the story answers the question at all (`asksFit`). */
  asksFit?: boolean;
  /** What the last three were turned down for, in plain words, where it's asked again. */
  wrong?: readonly string[];
  /**
   * What code alone reads: their words with nothing made general or held back, how their answers
   * to questions like this opened elsewhere, and whether it's at a job they've left.
   */
  unsent?: { theirs: string; openings?: readonly string[]; hasLeft?: boolean };
}

const Sentence = z.object({
  text: z.string().describe('the sentence'),
  from: z.array(z.number()).describe('the numbers of the facts it uses, none where it uses none'),
});
/** ... and, where the question has several parts, the one it answers. */
const PartSentence = Sentence.extend({
  part: z.number().describe('the number of the question’s part it answers'),
});
export type Sentence = z.infer<typeof Sentence> & { part?: number };

export interface Version {
  sentences: Sentence[];
}
export interface Versions {
  versions: Version[];
  /** Whether the story answers the question: false only where it was asked and doesn't. */
  fits?: boolean;
}
const versionOf = <T extends z.ZodType<Sentence>>(sentence: T) =>
  z.object({ sentences: z.array(sentence) });
const OneVersion = versionOf(Sentence);
const PartVersion = versionOf(PartSentence);
const versionsOf = <T extends z.ZodType<Version>>(version: T) =>
  z.object({ versions: z.array(version) });
/** What comes back: a question with one part is never asked for its number, which gets misread. */
export const OnePart = versionsOf(OneVersion);
export const SomeParts = versionsOf(PartVersion);
/** ... and, said first, whether the story answers the question, where that's asked. */
const Fits = z.object({ fits: z.boolean() });
const FitOnePart = Fits.extend(OnePart.shape);
const FitSomeParts = Fits.extend(SomeParts.shape);

/** What the request says where it asks that. */
export const FITS =
  'Say first whether these facts answer the question: "fits" is true where what happened is what the question asks about. Where it isn’t, "fits" is false and there are no versions.';

export const TELL_SYSTEM = [
  'You type an answer into a job application, as the applicant. They are not a writer. They are typing it in one go, the way they would tell it to someone at work, and they will not go back to tidy it.',
  [
    'WHAT IS TRUE. The numbered facts are everything that happened. Nothing else happened: no other event, conversation, person, step, result, number, length of time, tool or place, and no better an ending than the one given. What it was like before, what it cost them, who else was there, what somebody else wanted or thought of it and what came of it are all things that happened too, never thoughts to add. If a fact doesn’t say how, who or how long, neither do you: someone who was told was not phoned, and someone who isn’t said to be a he or a she is “they”.',
    'You may add what was in their head at the time: why they did it that way, what they were worried about, what annoyed them, what they thought of the other person’s side. One of these, two at the very most, ordinary ones that fit the facts. Every other sentence only says what happened: a reason beside every step is what a machine does. They are what makes it theirs, so make them about this exact thing, never general. They show the person cared how it turned out, for someone or for the work: “I thought the kids would get wet”, “she’d already done half of it and it seemed a waste”. Of all you could add, add the one that whoever is hiring for this job would be gladdest to hear, about somebody or something the facts already have: that they saw the other person’s side, minded that somebody was waiting, or cared that it was right for whoever had it next. Never that they weren’t sure of themselves or weren’t up to it, never a guess that somebody else meant badly, and never that they use or follow what the company makes.',
  ].join('\n'),
  'KEEP THE DETAIL. Every small particular in the facts goes in: which part, which thing, who to, what for. They are the reason a reader believes it. Call each thing by the name it has in the facts, never “it” or “one” where a reader could wonder which, and never swap it for something vaguer (“the freezer alarm” is not “a problem with the equipment”). Then check the question: if it asks for two things (“and what you did about it”), both are answered from the facts.',
  'HOW THEY TALK. Plain, a bit loose, complete sentences. Things joined with “so”, “but”, “because”, “and then”, sometimes two in one sentence. Contractions. When there’s a plain word and a neat one, the plain one, even if it takes more words or repeats a word. They don’t squeeze: a neat short sentence that carries a lot is a writer’s sentence, so let it take two. Where how they write is given, it comes before this.',
  [
    'Like this, first how a machine puts it and then how they would:',
    '- “Rather than delay the release, I flagged the risk.” / “I thought the release should still go out but I told her I was worried about it.”',
    '- “I walked them through the process, which helped them feel confident.” / “I showed them how to do it and they were fine after that.”',
    '- “With the deadline approaching, I coordinated with the team.” / “It was due the next day so I asked everyone what they had left.”',
    '- “Though it wasn’t perfect, we got a workable result.” / “It still wasn’t great but we could use it.”',
  ].join('\n'),
  'WHERE IT STARTS AND STOPS. It starts with what was going on, in a sentence nobody would notice (“We had a supplier who kept sending invoices as pictures”, never “This was about” or “The thing I’d pick is”). A question that asks for a thing they made or are proud of is answered by saying what it is first, in a short whole sentence (“I made a checklist for the fryers.”), never half of one (“A checklist for the fryers, because we”). The question is already on the page above, so the first sentence never says it back (“I’m proudest of”, “One thing I improved was”), even where they did. It goes in the order things happened. It stops on the last thing that happened, said flatly. Never a last line that looks back, sums up, weighs both sides or says what they got from it. What they thought or felt goes in the middle, beside the thing it’s about, and never on the end (“which I was really happy about”).',
  'NEVER: dashes, semicolons, colons, lists of three, “not X but Y”, “instead of just”, “rather than”, “which meant that”, a sentence that begins with an “-ing” word, a sentence that says what kind of person they are, words from job adverts, or a word they’d never say out loud at work, such as “flagged”, “ensure”, “approach”, “issue at hand”, “going forward”, “tackle”, “straightforward”.',
].join('\n\n');

/** What the request calls each kind of fact. */
const SAID_AS: Readonly<Record<Fact['tells'], string>> = {
  started: 'How it started',
  did: 'What they did',
  ended: 'How it ended',
  said: 'In their own words',
  detail: 'And',
};

/** The most characters of the posting sent: what it asks for comes in its first pages. */
const MOST_POSTING = 5_000;
/** ... and of a job's title or a company's name, which a page can make as long as it likes. */
const MOST_NAME = 300;

const page = (source: string, text: string | undefined): PageText[] =>
  text === undefined || text.trim() === '' ? [] : [{ source, text: text.trim() }];

const numbered = (lines: readonly string[]) =>
  lines.map((line, at) => `${String(at + 1)}. ${line}`).join('\n');

/** What's sent of the job, of them and of the story, each as the data it is. */
function pagesOf(telling: Telling): PageText[] {
  const { question, parts, facts, job, resume, stories = [], beside = [] } = telling;
  const { voice = [], changes = [], examples } = telling;
  return [
    ...page(
      'the job',
      [job?.title ?? '', job?.company ?? '']
        .map((one) => one.trim().slice(0, MOST_NAME))
        .filter((one) => one !== '')
        .join(', at '),
    ),
    ...page('what its posting says', job?.posting.slice(0, MOST_POSTING)),
    ...page('their resume', resume),
    ...page('other things they’ve told fillfree', stories.join('\n\n')),
    ...page('the question on the form', question),
    ...page('the question, split into its parts', parts.length > 1 ? numbered(parts) : undefined),
    ...page(
      'the facts: what happened, as they told it',
      numbered(
        facts.map(
          ({ tells, text, isTheirs }) =>
            `${SAID_AS[tells]}${isTheirs === true ? ', in their own words' : ''}: ${text}`,
        ),
      ),
    ),
    ...page('their answers already on this form', beside.join('\n\n')),
    ...page('how they write, from their own writing and their choices', voice.join('\n')),
    ...changes.flatMap(({ drafted, filled }, at) => [
      ...page(`draft ${String(at + 1)}, for a question like this one`, drafted),
      ...page(`draft ${String(at + 1)}, as they changed it before filling it in`, filled),
    ]),
    ...page(
      'answers by other people, to show how such answers move',
      examples.map(({ words }) => words).join('\n\n'),
    ),
  ];
}

/** The numbers of the facts a step is told from: theirs in their own words tell any of it. */
const numbersFor = (facts: readonly Fact[], tells: readonly Tells[]): number[] =>
  facts.flatMap((fact, at) =>
    tells.some((one) => one === fact.tells) ||
    (tells.length > 0 && (fact.tells === 'said' || fact.isTheirs === true))
      ? [at + 1]
      : [],
  );

/** What only an ending that went wrong says, or one that didn't go right. */
const WENT_BADLY = [
  // Not "it was never late" nor "nobody was annoyed".
  unlessNone(
    String.raw`late|later than|wrong|worse|annoy\p{L}*|upset|angry|unhappy|complain\p{L}*|disappoint\p{L}*|frustrat\p{L}*`,
    String.raw`fail\p{L}*|lost|lose|missed|broke\p{L}*|cancel\p{L}*|fell (?:through|apart)|gave up|let (?:\p{L}+ ){1,2}down`,
    'too (?:long|late|slow)|longer than|slower|differently|ran out of|told off|cost (?:us|me|them)|had to (?:cancel|redo|start (?:again|over)|do it again|apologi[sz]e|pay)',
  ),
  any(
    String.raw`(?:\p{L}+n’t|not|never|nobody|no one)(?! (?:have to|need|take long|only|sure)(?!\p{L}))(?: (?!(?:and|but|so) )\p{L}+){0,3} (?:work(?:ed|ing)?|happy|pleased|impressed|fixed|sorted|done|finish(?:ed)?|get (?:it|the|there|to)|ready|enough|right|perfect|great|good|ideal|agree[ds]?|convinced|change[ds]?|in time|on time|make it|(?:go|gone|end|turn(?:ed)? out) (?:(?:very|so|that|too|really|as|all that) )?(?:well|to plan|as planned))`,
    String.raw`only (?:\p{L}+ ){0,3}(?:half|part|some|one|a few|partly)|(?:half|partly) (?:done|finished|worked|fixed)`,
    String.raw`could(?: have|’ve) (?:gone|been|done) (?:\p{L}+ )?better|went along with it|still (?:\p{L}+n’t|not|got stuck|had to)|but (?:\p{L}+ )?had to|mis\p{L}+ed (?:it|the|one|a)`,
  ),
];

/** What says something bad became less, or was put right: "late orders went down". */
const GOT_BETTER = any(
  'fewer|(?:dropped|fell) (?:by|to|off)|halved|recovered|(?:went|gone|came|cut) down',
  '(?:stopped|stop) (?:getting|having|happening|losing|missing|complaining|coming|being)',
  String.raw`(?:got|came) (?:\p{L}+ ){0,3}back`,
);

/** Whether how it ended isn't all good: "they weren't happy", "we only got half of it done". */
export const endsBadly = (facts: readonly Fact[]): boolean =>
  facts.some(
    ({ tells, text }) =>
      tells === 'ended' &&
      !GOT_BETTER.test(curled(text)) &&
      WENT_BADLY.some((bad) => bad.test(curled(text))),
  );

/** What's asked for then: whoever says plainly what they'd change is the one a reader calls. */
const OWNING =
  'It didn’t all end well, and an answer that only reports that sounds like somebody who didn’t care. So one of the thoughts you add is an honest one about it, joined to the sentence it belongs to: what they should have done or said, or why the other person had a right to be annoyed (“I should have rung them first really”, “which was fair enough, they’d waited an hour”). It’s only a thought: never something they did about it afterwards or do now, unless a fact says so. Ordinary and short, with no lesson in it.';

/** The one thought their own words have room for: the honest one, where it didn't all end well. */
const ONE_THOUGHT = {
  'ended well':
    'Add one thing from their head at most, and put it where it counts: joined to what they chose to do, as why they went that way, which is what whoever’s hiring looks for. Nothing where they’ve said why already.',
  'ended badly':
    'Add one thing from their head at most: the honest one about how it ended, as below. Nothing where they’ve said so already.',
} as const;

/** How the facts go in: a tap is fillfree's words, so said in others; their own are the best there are. */
const factsIn = (facts: readonly Fact[], length: Length): string =>
  isTold(facts)
    ? [
        'Use every fact that matters to the question, down to the small particulars. Where they told it in their own words, those are the best there are: keep the ones that sound like them, start where they start, and only put right what’s wrong.',
        ONE_THOUGHT[endsBadly(facts) ? 'ended badly' : 'ended well'],
        asksForMore(
          length,
          facts.map(({ text }) => text),
        )
          ? 'Every other sentence is theirs, told once.'
          : 'Every other sentence is theirs, told once and no longer than they told it.',
      ].join(' ')
    : [
        'Use every fact, down to the small particulars, in other plain words than theirs where you can do it without making it neater or vaguer.',
        ...(facts.some(({ isTheirs }) => isTheirs)
          ? [
              'But what’s in their own words is the best there is: keep the ones that sound like them.',
            ]
          : []),
      ].join(' ');

/** A rule of the question's that how many words it runs to doesn't carry. */
export function ruleWords({ kind, ...rule }: Rule): string | undefined {
  const count = 'count' in rule ? String(rule.count) : '';
  if (kind === 'most-sentences') return `The form asks for ${count} sentences at most, in all.`;
  if (kind === 'fewest-sentences') return `The form asks for at least ${count} sentences, in all.`;
  if (kind === 'bullets')
    return 'The form asks for bullet points: every sentence is one, and starts with "- ".';
  return undefined;
}

/** What to write, in fillfree's words. */
function taskOf(telling: Telling): string {
  const { parts, facts, shape, length, examples, beside = [], changes = [], language } = telling;
  const { where, also = [], isClose = false, asksFit = false, wrong = [] } = telling;
  const [least, most] = length;
  const order = shape.steps.flatMap(({ say, from = [] }) => {
    const used = numbersFor(facts, from);
    // A step told from what they never gave would read as one to make up.
    if (from.length > 0 && used.length === 0) return [];
    return [`- ${say}${used.length === 0 ? '' : ` [${used.join(', ')}]`}`];
  });
  return [
    where === undefined
      ? undefined
      : `Where it happened: ${where}. Say so once, in passing (“our team at …”), and not as the first words.`,
    also.length === 0 ? undefined : also.join('\n'),
    asksFit ? FITS : undefined,
    examples.length === 0
      ? undefined
      : 'The answers by other people are theirs. Take from them only how they are told: none of their words, phrases or facts can appear in yours.',
    // What they tapped is in fillfree's words, so there's no wording of theirs to keep to.
    isClose && isTold(facts)
      ? 'Tell it in the order they did, and keep it close to how they said it: their words and their sentences, with only what’s wrong put right.'
      : `Tell it in this order. It’s an order, not a list to tick off, so leave out a step with nothing true to say:\n${order.join('\n')}`,
    parts.length > 1
      ? `The question has ${String(parts.length)} parts. Answer each, in order, and say of each sentence which part it’s for. Something in the facts nearly always answers a part, in other words than its own: what was slower, plainer or put off is what was given up. Say it so nobody has to look for it, the way they’d say it in passing (“it did mean we started a week later”), never with the part’s own words as a label on it (“The trade-off was”, “What we gave up was”, “We measured it by”). Only where nothing does, leave that part out: they’re asked for it afterwards, so never make an answer up for it.`
      : undefined,
    ...telling.rules.map(ruleWords),
    `Between ${String(least)} and ${String(most)} words, and nothing said twice. ${factsIn(facts, length)} The job and the resume are there so you know who is talking and what the reader cares about. Don’t list the resume or mention the company.`,
    endsBadly(facts) ? OWNING : undefined,
    beside.length === 0
      ? undefined
      : 'Their answers already on this form are read beside this one: don’t repeat a sentence, a reason or an opening from them.',
    changes.length === 0
      ? undefined
      : 'Write the way their changes show they like it, taking only how they changed each: no words, facts or story from them.',
    wrong.length === 0
      ? undefined
      : `The last three were turned down, so none of this again:\n${wrong.map((one) => `- ${one}`).join('\n')}`,
    writeIn(language),
    'Write three versions that differ in how they start, what they dwell on and what is added from their head, not only in wording. Then read each one back as someone who has hired for this job for years and is tired of reading these. Any sentence that sounds written, say it again the way they’d say it. Any that anyone could have put in any answer, or that only says again what another one said, take it out.',
    'Give each version sentence by sentence.',
  ]
    .filter((line) => line !== undefined)
    .join('\n\n');
}

/** That it has said the facts answer the question, which comes before any version. */
const IT_FITS = /"fits"\s*:\s*true/u;

/**
 * Reads each version once the last of it is typed, and gives `found` them all at the first that's
 * enough. None where it was asked whether the facts answer the question and hasn't said they do.
 */
function untilEnough(
  { parts, asksFit }: Telling,
  isEnough: (version: Version) => boolean,
  found: (versions: Version[]) => void,
): (soFar: string) => void {
  const shape = parts.length > 1 ? PartVersion : OneVersion;
  let read = 0;
  return (soFar) => {
    if (asksFit === true && !IT_FITS.test(soFar)) return;
    const typed = itemsSoFar(soFar, 'versions');
    const isNew = typed.length > read;
    // Fewer than before where it was asked again and starts over.
    read = typed.length;
    if (!isNew) return;
    // One in some other shape is refused with the whole answer, as it always is.
    const versions = z.array(shape).safeParse(typed).data ?? [];
    const last = versions.at(-1);
    if (last !== undefined && isEnough(last)) found(versions);
  };
}

/**
 * The one request that tells it three ways, which a strong model writes. Where one of them is good
 * enough as it is (`isEnough`), the ones typed so far are given back at once, with the rest still
 * on their way: whoever's waiting waits for one answer and not for three.
 */
export function tellTask(
  telling: Telling,
  isEnough?: (version: Version) => boolean,
): Task<Versions> {
  const pages = pagesOf(telling);
  const isSplit = telling.parts.length > 1;
  const size = pages.reduce((sum, { text }) => sum + text.length, 0);
  return {
    name: 'write an answer',
    needs: { strong: true, structured: true, inputTokens: 1_900 + Math.ceil(size / 3) },
    async run(provider, signal) {
      const early = Promise.withResolvers<Version[]>();
      const whole = provider.structured<Versions>({
        messages: buildMessages({ system: TELL_SYSTEM, task: taskOf(telling), pages }),
        name: 'answer_versions',
        schema: isSplit
          ? telling.asksFit === true
            ? FitSomeParts
            : SomeParts
          : telling.asksFit === true
            ? FitOnePart
            : OnePart,
        // It tells three and reads them back, which is its thinking: more only makes it slow.
        thinking: 'off',
        ...(signal === undefined ? {} : { signal }),
        ...(isEnough === undefined
          ? {}
          : { onText: untilEnough(telling, isEnough, early.resolve) }),
      });
      return Promise.race([
        whole,
        early.promise.then((versions) => ({ value: { versions }, ends: whole })),
      ]);
    },
  };
}
