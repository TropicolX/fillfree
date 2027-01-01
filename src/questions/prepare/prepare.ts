import { z } from 'zod';
import { itemsSoFar } from '../../ai/items-so-far';
import { buildMessages, type PageText } from '../../ai/prompt';
import type { Task } from '../../ai/run-task';
import { logger } from '../../lib/logger';
import { QUESTION_KINDS, type QuestionKind } from '../kind-names';
import { kindFromWording } from '../kinds';
import { answerLanguage, writeIn } from '../language';
import { stepsHeld } from './held';
import { SCENES, sceneFor } from './scenes';

/*
 * What somebody could tap to answer a form's written question (SPEC 4.14, "Taps first, and the
 * answer straight after"), made ready by their AI as the form is read. It's shown the question, the
 * job and their resume, works out what the answer needs that the resume doesn't say, and asks for
 * that in two steps at most: how it was done, and one thing that happened. Nothing it suggests is
 * true until it's tapped.
 */

/** One thing to tap: a few words, or a small scene with the name they'd know it by. */
export interface Choice {
  name: string;
  /** What happened, told as they'd tell it: only where the choice is a scene. */
  scene?: string;
}

export interface AskStep {
  prompt: string;
  /** Whether they tap all that's true, or the one that's closest. */
  many: boolean;
  choices: readonly Choice[];
}

/** A question made ready: its kind, and what its card asks. No steps where another card asks it. */
export interface Prepared {
  kind: QuestionKind;
  steps: readonly AskStep[];
  /** Whether another step may be on its way still: this one's shown meanwhile. */
  isMore?: true;
}

/** What's known of the job and the person: the more there is, the less is asked. */
export interface PreparedFor {
  job?: string | undefined;
  company?: string | undefined;
  /** The words of its posting. */
  posting?: string | undefined;
  /** Their resume, as text. */
  resume?: string | undefined;
  /** The form's other written questions, which have steps of their own. */
  others?: readonly string[];
  /** Where the question comes among them, from 0: the scenes asked for differ from one to the next. */
  at?: number;
}

/** Plain, with no lengths or counts, as strict structured outputs want: code holds it after. */
const Kind = z.enum(QUESTION_KINDS);
const ModelStep = z.object({
  prompt: z.string(),
  many: z.boolean(),
  choices: z.array(
    z.object({
      name: z.string().describe('the choice, or the scene’s name'),
      scene: z.string().describe('what happened, or empty where the choice isn’t a scene'),
    }),
  ),
});
export const ModelPrepared = z.object({
  kind: Kind,
  wants: z
    .array(z.string())
    .describe('what whoever reads the answer wants to find in it, part by part, a few words each'),
  steps: z.array(ModelStep),
});
export type ModelPrepared = z.infer<typeof ModelPrepared>;

const SYSTEM = [
  'Somebody is applying for a job. You have their resume, the job, and one written question from its form. They will tap and not type, so you prepare the taps that get what a good answer needs and the resume doesn’t say. What they tap is all the writer will have, so whatever should be in the answer has to be in a choice.',
  '"kind" is what the question asks for: a-time-when (something they did or that happened), how-you-work (how they do something), skill-check (which skills, tools or methods they know or have used, or a test of them), factual (a plain fact about them), why (why this job or company, what they want), opinion (their view on something), about-you (who they are) or sensitive (the right to work, sponsorship, pay, start date, health, identity, a record). For why, opinion, about-you and sensitive give no steps. Nor where the question tests them, with a problem to solve, something to explain or something to write.',
  '"wants" is what whoever reads the answer wants to find in it, part by part. Then take what the resume already says of it: never ask for that. What’s left is what you ask, in two steps at most. One is better where one is enough.',
  'Where the question is about one thing they did ("walk me through…"), don’t ask which: take the piece of work on the resume that fits the question best, and name it in the first prompt ("The ticket API at Northwind: how was it put together?"). Where it asks how they do something, take the place they worked that fits best, and name that.',
  'The first step is how it was or is done, and they tap all that’s true. Its choices cover every part of the question between them, at least two for each part, the ordinary ones first, six at most. Each is one plain, particular thing, fourteen words at most, starting with a capital letter and said the way they’d say it: "Every change gets its own preview link", "I look at their work before the morning meeting". Never a virtue, a principle or a benefit, and nothing off a poster ("well-defined tasks", "timely feedback", "ensuring quality"). Where the question names a tool or a skill the resume doesn’t have, a choice says how far they’ve got with it, honestly: "Never used it", "Read the settings but never set it up".',
  'The second step gets what makes the answer theirs: one real thing from that work, of the kind you’re told to ask for. Each choice there is a small scene: a name of three to six words they’d know it by ("Staging had old settings"), and then the scene itself in 25 to 45 words, two or three sentences, the way they’d tell a friend at work, loose and a bit uneven, with what they thought at the time where that’s natural. "Things kept passing on staging and breaking live. Took me a while to see staging still had old settings. They’re all in one file now and the build checks it, which I should’ve done from the start." Three scenes, each about a different ordinary thing that people with this job at this kind of place really run into, set in the work on their resume, with the actual thing in it (the screen, the order, the test, the message) and not "an issue" or "the data". Nothing heroic, no time or amount, and nobody’s name. An end that’s only all right, or that cost something, is better than a good one.',
  'Where the question is only which or whether, the first step is how far they’ve got with what it names and the resume doesn’t, one choice for each, and the second is what they’ve mostly used the rest for: each choice a name, and a sentence or two with the actual thing in it.',
  'Where the form asks the same question twice, the first is mostly about its first half and the second about its second, so each stands alone and nothing is asked or told twice.',
  'A prompt is only the question: the card says itself how many to tap. Nothing is true until they tap it. No numbers they’d have to look up.',
].join('\n');

/** The most sent of a posting and of a resume, in characters, each: a longer one is cut there. */
const MOST_SENT = 6_000;
/** What the request takes besides them, in tokens: its instructions and the answer's shape. */
const OVERHEAD_TOKENS = 2_400;

const cut = (text: string | undefined) => (text ?? '').trim().slice(0, MOST_SENT);

/** The one request that makes a question ready. `onText` is told its answer as it's typed. */
export function prepareTask(
  question: string,
  about: PreparedFor = {},
  onText?: (soFar: string) => void,
): Task<ModelPrepared> {
  const { others = [], at = 0 } = about;
  const job = [about.job, about.company].map((part) => cut(part)).filter((part) => part !== '');
  const pages: PageText[] = [
    { source: 'the applicant’s resume', text: cut(about.resume) },
    { source: 'the job', text: job.join(', at ') },
    { source: 'job posting', text: cut(about.posting) },
    { source: 'the form’s other questions', text: others.map((one) => `- ${one}`).join('\n') },
    { source: 'the question on the form', text: question },
  ].filter(({ text }) => text !== '');
  const sent = pages.reduce((sum, { text }) => sum + text.length, 0);
  // The same question again is told from its other half.
  const isAgain = others.slice(0, at).includes(question);
  return {
    // Shown in Usage as "Prepare a question".
    name: 'prepare a question',
    needs: { best: true, structured: true, inputTokens: OVERHEAD_TOKENS + Math.ceil(sent / 2.5) },
    async run(provider, signal) {
      const answer = await provider.structured({
        messages: buildMessages({
          system: SYSTEM,
          task: [
            'Prepare the taps for the question above.',
            `Where its second step asks for something that happened, ask for ${SCENES[sceneFor(question, at)]}.`,
            isAgain ? 'The form has asked it once already: this is the second time.' : '',
            others.length > 0 ? 'The other questions are prepared on their own.' : '',
            writeIn(answerLanguage(question, about.posting)),
          ]
            .filter((line) => line !== '')
            .join(' '),
          pages,
        }),
        name: 'question_taps',
        schema: ModelPrepared,
        ...(onText === undefined ? {} : { onText }),
        ...(signal === undefined ? {} : { signal }),
      });
      return {
        value: answer.value,
        model: answer.model,
        ...(answer.usage ? { usage: answer.usage } : {}),
      };
    },
  };
}

/** The kinds of question whose own cards ask them: none has steps here. */
const ASKED_ELSEWHERE: readonly QuestionKind[] = ['why', 'opinion', 'about-you', 'sensitive'];

/** The kind and the first step of an answer still being typed, once both are there. */
function firstOf(soFar: string): Pick<ModelPrepared, 'kind' | 'steps'> | undefined {
  const kind = Kind.safeParse(/"kind"\s*:\s*"([^"]*)"/.exec(soFar)?.[1]);
  const step = ModelStep.safeParse(itemsSoFar(soFar, 'steps')[0]);
  return kind.success && step.success ? { kind: kind.data, steps: [step.data] } : undefined;
}

/**
 * A question made ready by the person's AI (`ask` runs the request), held in code. One whose
 * wording says another card asks it is never sent, so what an AI calls a question on pay or the
 * right to work doesn't matter. Nothing where the request fails: the question's own card then asks
 * it in its general way.
 *
 * `onFirst` is given its first step as soon as that's typed, to be tapped while the second still
 * is. That step then stays as it was given, whatever comes after: somebody may have tapped it.
 */
export async function prepareQuestion(
  question: string,
  ask: (task: Task<ModelPrepared>) => Promise<ModelPrepared>,
  about: PreparedFor = {},
  onFirst?: (first: Prepared) => void,
): Promise<Prepared | undefined> {
  const worded = kindFromWording(question);
  if (worded !== undefined && ASKED_ELSEWHERE.includes(worded)) return { kind: worded, steps: [] };
  const known = [question, about.resume ?? ''].join('\n');
  const held = ({ kind, steps }: Pick<ModelPrepared, 'kind' | 'steps'>): Prepared => ({
    kind,
    steps: ASKED_ELSEWHERE.includes(kind) ? [] : stepsHeld(steps, known),
  });
  let shown: Prepared | undefined;
  const onText = (soFar: string) => {
    if (shown !== undefined) return;
    const typed = firstOf(soFar);
    const first = typed === undefined ? undefined : held(typed);
    if (first === undefined || first.steps.length === 0) return;
    shown = first;
    onFirst?.({ ...first, isMore: true });
  };
  const prepared = await ask(
    prepareTask(question, about, onFirst === undefined ? undefined : onText),
  ).catch((error: unknown) => {
    logger.warn('Panel: their AI couldn’t prepare a question', error);
    return undefined;
  });
  if (prepared === undefined) return shown;
  if (shown === undefined) return held(prepared);
  // What follows its own first, which may be another than the one shown, and one that isn't held.
  const second = held({ kind: prepared.kind, steps: prepared.steps.slice(1) }).steps.slice(0, 1);
  return { kind: shown.kind, steps: [...shown.steps, ...second] };
}
