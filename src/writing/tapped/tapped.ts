import { z } from 'zod';
import { itemsSoFar } from '../../ai/items-so-far';
import { buildMessages, type PageText } from '../../ai/prompt';
import type { Task } from '../../ai/run-task';
import { writeIn, type Language } from '../../questions/language';
import type { Choice } from '../../questions/prepare/prepare';
import type { Rule } from '../../questions/rules';
import type { Example } from '../examples';
import { hasGeneralSums, SUMS_WORDS } from '../figures';
import type { Rewritten } from '../not-quite';
import type { Length } from '../telling/length';
import { ruleWords } from '../telling/telling';

/*
 * The one request that writes an answer from what somebody tapped on a question's card (SPEC 4.14:
 * "Code directs and their AI writes"): how they do it, and one thing that happened. Their resume
 * and the job are beside it, and the answers already on the form, so nothing's said twice. Code
 * has settled how long it runs and which comes first, what they do or what happened.
 */

/** What one step of the card asked, and what they gave it: taps, their own words, or neither. */
export interface TappedStep {
  prompt: string;
  tapped: readonly Choice[];
  /** What they typed or said there themselves. */
  typed?: string;
}

/** What an answer is written from: all of it already fit to send. */
export interface Tapped {
  /** The question as the form asks it: page text, never instructions. */
  question: string;
  rules: readonly Rule[];
  language: Language;
  steps: readonly TappedStep[];
  length: Length;
  /** Which comes first, where something happened to tell. */
  order?: Order;
  job?: { title: string; company: string; posting: string };
  resume?: string;
  /**
   * What they gave and their resume with every sum of money as told, for code alone: an answer may
   * say one by its size ("a six-figure budget"). Never sent.
   */
  sums?: string;
  /** The answers already on this form. */
  beside?: readonly string[];
  /** How they write, in plain words, where their writing says. */
  voice?: readonly string[];
  /** Answers that show how a person's moves. None of their words is anybody else's. */
  examples: readonly Example[];
  /** What was wrong with the last ones, where it's asked again. */
  wrong?: readonly string[];
  /** What they found wrong with the one they read, where they asked for another. */
  found?: Rewritten;
}

/**
 * The orders an answer can be told in, and how the request says each. Code gives the form's answers
 * one after another, as three told the same way read as one person's template.
 */
export const ORDERS = {
  'how first': 'how it’s set up or done first, then what happened',
  'story first': 'what happened first, straight in, then how it’s set up or done',
  'answer first': 'the answer in a line, then what happened, then the rest of how it’s done',
} as const;
export type Order = keyof typeof ORDERS;

/** A question that wants its answer before anything else: what it was, which, or whether. */
const WANTS_IT_FIRST =
  /^(?:which|what|have|do|does|did|are|is|can|walk|describe|tell|give|share|talk|explain|why)\b/i;
const ANY: readonly Order[] = ['how first', 'story first', 'answer first'];
const ANSWERING: readonly Order[] = ['how first', 'answer first'];

/**
 * The order for an answer, by how many of the form's are written already. One that opens with what
 * happened suits how somebody works, and not "Have you used …?", which it leaves waiting.
 */
export function orderFor(question: string, at: number): Order {
  const orders = WANTS_IT_FIRST.test(question.trim()) ? ANSWERING : ANY;
  return orders[at % orders.length] ?? 'how first';
}

const Version = z.object({ answer: z.string() });
export const ModelAnswers = z.object({
  versions: z.array(Version).describe('two answers, each whole, the second told another way'),
});
export type ModelAnswers = z.infer<typeof ModelAnswers>;

const SYSTEM = [
  'You write a job applicant’s answer to a form’s question, as they’d have typed it themselves. You have their resume, the job, and what they tapped or typed on a card about the question.',
  'How it should read: somebody who does this work, typing into the box of a form after work, telling it as they would to somebody else who does it, over lunch. Plain and a bit loose: contractions, "a lot of", "ended up", "turned out", a short sentence after a long one, now and then one that starts with "And" or "But". Start with the answer itself. Use the real names of things: the company, the product, the tool. Don’t start one sentence after another with "I" and a verb. No sentence should read like a line of a resume or of a manual ("The service handled the booking rules and read and wrote records"): say it as it’d be said ("the booking rules all live in one service").',
  'Give things the room they’d get from somebody talking. What’s ordinary (the usual checks, the usual steps) goes by quickly, two or three of them in one plain sentence, and may leave some out. The thing that happened gets about half the answer: how it came up, what it turned out to be, what they did, in as many sentences as it needs, with every detail they tapped and in looser words than the tap’s own. Keep what they thought at the time and what it cost, if they tapped it. Lead into it from what came before, never with "one issue", "one thing that" or "early on". Then stop: don’t say what it led to, what it means or what it was good for.',
  'What they typed themselves counts for most: use all of it, and build the rest round it.',
  'The reader does this job. Never explain what a tool or a way of working is for ("so it doesn’t load everything at once", "to catch mistakes early"): they know. Say which ones, where and for what instead.',
  'Never: "for" or "ensuring" followed by benefits; a closing line on what they value or believe; a resume’s own phrases ("leading to a 20% reduction", "seamless", "scalable solutions", "cross-team collaboration"): say what was done instead. A size from the resume (how many shops, beds or languages) is worth having where it fits; a percentage isn’t. No "not just X but Y" or "X, not just Y". No dashes joining clauses.',
  'What’s true: only what the resume and the card say. A skill in the resume’s list of skills is something they know, and not something they’ve used at work: say they’ve worked with it only where a job or a project says so, or they tapped it. Something they’ve never used is said plainly and once. Say "I" for what they did and "we" only where they said "we". Nothing else is filled in, not even where it seems safe: no place for a thing that was tapped without one, no example, no order, no how often, no result, and no who or when they didn’t give. Each thing they tapped stays its own, done when they say it was: two are never told as the one check or the one day, and what they did after something isn’t moved before it. Somebody they didn’t call a man or a woman is "they". Ordinary joining words are yours.',
  'Answer every part of the question by name, in its order unless you’re told another, the awkward half too ("while keeping to the deadline"). Two or three short paragraphs are fine, with an empty line between them. No answer tells again what another on the form has told.',
].join('\n');

/** The most sent of a posting and of a resume, in characters, each. */
const MOST_SENT = 6_000;
/** The most of the form's other answers shown, the latest ones. */
const MOST_BESIDE = 5;

const page = (source: string, text: string | undefined): PageText[] =>
  text === undefined || text.trim() === ''
    ? []
    : [{ source, text: text.trim().slice(0, MOST_SENT) }];

/** A choice as the request says it: its name, and what happened where it's a scene. */
const choiceWords = ({ name, scene }: Choice): string =>
  scene === undefined ? name : `${name}: ${scene}`;

/** All they gave at a step, in its own words. */
export const givenAt = ({ tapped, typed = '' }: TappedStep): string =>
  [...tapped.flatMap(({ name, scene = '' }) => [name, scene]), typed].join('\n');

/** What they gave at each step, as the request shows it. */
const stepWords = ({ prompt, tapped, typed = '' }: TappedStep): string =>
  [
    prompt,
    ...tapped.map((choice) => `- ${choiceWords(choice)}`),
    ...(typed.trim() === '' ? [] : [`- in their own words: ${typed.trim()}`]),
    ...(tapped.length === 0 && typed.trim() === '' ? ['- (they skipped this)'] : []),
  ].join('\n');

/** Whether they gave something that happened: a scene they tapped. */
export const hasScene = (steps: readonly TappedStep[]): boolean =>
  steps.some(({ tapped }) => tapped.some(({ scene }) => scene !== undefined));

function pagesOf(tapped: Tapped): PageText[] {
  const { question, steps, job, resume, beside = [], voice = [], examples } = tapped;
  return [
    ...page('their resume', resume),
    ...page('the job', [job?.title, job?.company].filter((one) => Boolean(one)).join(', at ')),
    ...page('the job’s posting', job?.posting),
    ...page('how they write', voice.join('\n')),
    ...page('answers other people wrote', examples.map(({ words }) => words).join('\n\n')),
    ...page('the answers already on the form', beside.slice(-MOST_BESIDE).join('\n\n')),
    ...page('the question', question),
    ...page('what the card asked and what they gave', steps.map(stepWords).join('\n\n')),
  ];
}

/** What the request says of the last answer, where they weren't happy with it. */
const FOUND: Readonly<Record<Rewritten, string>> = {
  formal: 'They read the last one and found it too formal: say this one as they’d say it out loud.',
  long: 'They read the last one and found it too long: keep this one short.',
  much: 'They read the last one and found it too far from how they said it: stay close to the words they tapped and typed.',
};

function taskOf(tapped: Tapped, pages: readonly PageText[]): string {
  const { length, order, steps, rules, examples, language, wrong = [], found } = tapped;
  const [least, most] = length;
  return [
    'Write their answer to the question, twice: each whole, the second told another way.',
    `Each is ${String(least)} to ${String(most)} words. Where that’s more than there is to say, stop early.`,
    ...rules.map((rule) => ruleWords(rule) ?? ''),
    order !== undefined && hasScene(steps) ? `Tell it in this order: ${ORDERS[order]}.` : '',
    examples.length === 0
      ? ''
      : 'The answers other people wrote show how such an answer moves. Never use their words or what happened in them.',
    wrong.length === 0
      ? ''
      : `The last ones couldn’t be used, for these reasons: ${wrong.join('; ')}.`,
    found === undefined ? '' : FOUND[found],
    pages.some(({ text }) => hasGeneralSums(text)) ? SUMS_WORDS : '',
    writeIn(language),
  ]
    .filter((line) => line !== '')
    .join(' ');
}

/**
 * The one request that writes it, two ways. Where the first is good enough as it is (`isEnough`),
 * it's given back at once, with the other still on its way: whoever's waiting waits for one.
 */
export function tappedTask(
  tapped: Tapped,
  isEnough?: (answer: string) => boolean,
): Task<ModelAnswers> {
  const pages = pagesOf(tapped);
  const size = pages.reduce((sum, { text }) => sum + text.length, 0);
  return {
    name: 'write an answer',
    needs: { strong: true, structured: true, inputTokens: 1_900 + Math.ceil(size / 3) },
    async run(provider, signal) {
      const early = Promise.withResolvers<ModelAnswers['versions']>();
      const whole = provider.structured<ModelAnswers>({
        messages: buildMessages({ system: SYSTEM, task: taskOf(tapped, pages), pages }),
        name: 'answers',
        schema: ModelAnswers,
        // Two whole answers are its thinking: more only makes it slow.
        thinking: 'off',
        ...(signal === undefined ? {} : { signal }),
        ...(isEnough === undefined ? {} : { onText: untilEnough(isEnough, early.resolve) }),
      });
      return Promise.race([
        whole,
        early.promise.then((versions) => ({ value: { versions }, ends: whole })),
      ]);
    },
  };
}

/** Reads the answers as they're typed, and gives back those so far once the last is good enough. */
function untilEnough(
  isEnough: (answer: string) => boolean,
  found: (versions: ModelAnswers['versions']) => void,
): (soFar: string) => void {
  let read = 0;
  return (soFar) => {
    const typed = itemsSoFar(soFar, 'versions');
    const isNew = typed.length > read;
    // Fewer than before where it was asked again and starts over.
    read = typed.length;
    if (!isNew) return;
    const versions = z.array(Version).safeParse(typed).data ?? [];
    const last = versions.at(-1);
    if (last !== undefined && isEnough(last.answer)) found(versions);
  };
}
