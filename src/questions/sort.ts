import { z } from 'zod';
import { ProviderError } from '../ai/errors';
import { buildMessages, type PageText } from '../ai/prompt';
import { NoRouteError, type Task } from '../ai/run-task';
import { asksHowHeard } from './heard';
import { kindFromWording, QUESTION_KINDS, type QuestionKind } from './kinds';

/**
 * What the model says of a question whose wording doesn't say its kind. Plain, with no lengths
 * or counts: strict structured outputs refuse those, and one tap too many would lose the kind
 * the model got right. What it says is held to them in code (`tapsKept`, `saidOf`).
 */
export const ModelSort = z.object({
  kind: z.enum(QUESTION_KINDS),
  after: z.string(),
  taps: z.array(z.string()),
  more: z.string(),
});
export type ModelSort = z.infer<typeof ModelSort>;

/**
 * A question sorted: its kind, and where the model sorted it, the short answers its card offers
 * to tap, at least two or none. `asked` says whether a request was made for it.
 */
export type Sorted =
  | { kind: QuestionKind; asked: false }
  | {
      kind: QuestionKind;
      asked: true;
      taps: readonly string[];
      /** What they likely want to know, to follow those words. Left out where none was given. */
      after?: string;
      /** The one question whose answer would make theirs strong: "What did you use them for?" */
      more?: string;
    };

/**
 * What's known of the job a question is asked for, and of the person, each left out where it
 * isn't: the more there is, the closer the taps are to what this employer would look for.
 */
export interface SortFor {
  /** The job's title. */
  job?: string | undefined;
  company?: string | undefined;
  /** The words of its posting. */
  posting?: string | undefined;
  /** Their resume, as text. */
  resume?: string | undefined;
}

const SYSTEM =
  'You read one question from a job application form, work out what the employer is likely after ' +
  'for this job, and suggest what the applicant could tap to answer it. You may be given the ' +
  'job, its posting and the applicant’s resume. ' +
  '"kind" is one of: a-time-when (asks for a story from their past), ' +
  'how-you-work (how they approach their work), why (why this job or company, what they want), ' +
  'opinion (their view on something), skill-check (which skills, tools or methods they know or ' +
  'use, how well, or a test of them), about-you (who they are), sensitive (the right to work, ' +
  'sponsorship, pay, start date, health, identity, a record) or factual (a plain fact about them). ' +
  '"after" is what the employer most likely wants to learn from the answer, for this job, in ' +
  'fifteen words at most that follow "They likely want to know", spoken to the applicant, such as ' +
  '"which charts you’ve used, and what for": start it with which, whether, how, what or why. ' +
  '"taps" are short answers the applicant could tap, each a few words. For a-time-when, two to ' +
  'four, each a moment the story could be about, such as "A launch that slipped". For ' +
  'how-you-work, two to four, each something they could use it for, such as "Planning a route". ' +
  'For skill-check and factual, four to eight, each an answer that could be true of this ' +
  'applicant: first what their resume shows, then what this employer would most look for. ' +
  'Before you give one, ask whether it is itself what the question asks for: asked for charts, ' +
  'a chart is and a compass isn’t, though it’s on their resume. Leave out any that isn’t. Name ' +
  'real, current things, never a kind of thing: a question about tools gets the tools’ own ' +
  'names. Never say how well or how long they’ve done one. Where the question tests them, with ' +
  'a problem to solve, something to explain or something to write, give no taps. Never an ' +
  'answer to a sensitive question: for one, give the kind alone with no taps. For the other ' +
  'kinds, two to four short starts in their own voice. ' +
  '"more" is one short question to the applicant for the one detail that would make the answer ' +
  'strong, ten words at most, such as "What did you use them for?".';

/**
 * The most characters sent of a posting and of a resume, each: a longer one is cut there. An AI
 * that can't take that much, as Chrome's built-in one, is sent the start of each.
 */
const MOST_SENT = 6_000;
const MOST_SENT_SMALL = 2_500;
/** What the request takes besides them, in tokens: its instructions and the answer's shape. */
const OVERHEAD_TOKENS = 700;

const cut = (text: string | undefined, most: number) => (text ?? '').trim().slice(0, most);

/**
 * The one request for a question code couldn't sort: its kind and its taps (SPEC 4.14), with at
 * most `most` characters of the posting and of the resume.
 */
export function sortTask(
  question: string,
  about: SortFor = {},
  most: number = MOST_SENT,
): Task<ModelSort> {
  const job = [cut(about.job, 300), cut(about.company, 300)].filter((part) => part !== '');
  const pages: PageText[] = [
    { source: 'a question on an application form', text: question },
    { source: 'the job', text: job.join(', at ') },
    { source: 'job posting', text: cut(about.posting, most) },
    { source: 'the applicant’s resume', text: cut(about.resume, most) },
  ].filter(({ text }) => text !== '');
  const sent = pages.reduce((sum, { text }) => sum + text.length, 0);
  return {
    name: 'sort a question',
    // The taps are only as good as what reads the question, so it goes to their best AI, and to
    // Chrome's built-in one only where that's all there is.
    needs: { best: true, structured: true, inputTokens: OVERHEAD_TOKENS + Math.ceil(sent / 2.5) },
    async run(provider, signal) {
      const answer = await provider.structured({
        messages: buildMessages({
          system: SYSTEM,
          task: 'Read the question on the application form above: its kind, what it’s after, the taps for its card and the one question more.',
          pages,
        }),
        name: 'question_sort',
        schema: ModelSort,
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

/**
 * Whether their AI reads a question asked in a box of several lines: one whose wording doesn't say
 * its kind, and a fact ("Do you have experience with radar? Tell us about it."), whose box would
 * have nothing to tap. Not where they found the job: fillfree answers that from where it found it.
 */
export function isSorted(question: string): boolean {
  const kind = kindFromWording(question);
  return kind === undefined || (kind === 'factual' && !asksHowHeard(question.toLowerCase()));
}

/**
 * A question's kind (SPEC 4.14, "Sorting each question"): from its wording, with no request; or
 * else from the person's AI, in the one request that also suggests its taps (`ask` runs it), read
 * with the job and their resume where they're known (`about`, asked only then). Nothing where
 * that request fails: the card asks in its general way. A question the model calls sensitive is
 * kept as one, and offered nothing: no answer is ever suggested for it (SPEC 2.4). `open` is for a
 * question asked in a box of several lines, where a fact is read too (`isSorted`).
 */
export async function sortQuestion(
  question: string,
  ask: (task: Task<ModelSort>) => Promise<ModelSort>,
  about: () => Promise<SortFor> = () => Promise.resolve({}),
  { open = false }: { open?: boolean } = {},
): Promise<Sorted | undefined> {
  const kind = kindFromWording(question);
  if (kind !== undefined && !(open && isSorted(question))) return { kind, asked: false };
  const known = await about().catch((): SortFor => ({}));
  const sorted = await ask(sortTask(question, known))
    .catch((error: unknown) => {
      if (!isTooLong(error)) throw error;
      return ask(sortTask(question, known, MOST_SENT_SMALL));
    })
    .catch(() => undefined);
  if (sorted === undefined) return undefined;
  if (sorted.kind === 'sensitive') return { kind: 'sensitive', asked: true, taps: [] };
  const after = clauseOf(saidOf(sorted.after, LONGEST_AFTER));
  const more = saidOf(sorted.more, LONGEST_MORE);
  return {
    kind: sorted.kind,
    asked: true,
    taps: tapsKept(sorted.taps, isOwnCardKind(sorted.kind) ? MOST_ON_ITS_CARD : MOST_TAPS),
    ...(after === undefined ? {} : { after }),
    ...(more?.endsWith('?') === true ? { more } : {}),
  };
}

/** Whether a request was more than any AI of theirs takes, by its known size or as it was sent. */
const isTooLong = (error: unknown): boolean =>
  (error instanceof NoRouteError && error.reason === 'too-large') ||
  (error instanceof ProviderError && error.kind === 'too-large');

/** The kinds whose taps go on the question's own card, as answers, rather than on a capture card. */
export const isOwnCardKind = (kind: QuestionKind): boolean =>
  kind === 'skill-check' || kind === 'factual';

/** The most characters of what a question is after, and of the question more. */
const LONGEST_AFTER = 120;
const LONGEST_MORE = 80;

/** What follows "They likely want to know": "Whether you’ve run one." is "whether you’ve run one". */
function clauseOf(said: string | undefined): string | undefined {
  const clause = said?.replace(/[.!?…]+$/, '');
  return clause !== undefined &&
    /^(?:which|whether|how|what|why|where|when|who|if|that)\b/i.test(clause)
    ? clause.charAt(0).toLowerCase() + clause.slice(1)
    : undefined;
}

/** A line the model wrote for the card, as it's shown: curly apostrophes, and none that runs long. */
function saidOf(line: string, longest: number): string | undefined {
  const said = line.trim().replace(/\s+/g, ' ').replace(/'/g, '’');
  return said === '' || said.length > longest ? undefined : said;
}

/**
 * The most taps a capture card offers and a question's own card does, the fewest worth offering,
 * and the most characters in one.
 */
const MOST_TAPS = 4;
const MOST_ON_ITS_CARD = 8;
const FEWEST_TAPS = 2;
const LONGEST_TAP = 60;

/**
 * The words the cards end their lists with themselves: the story card's "Something else" and the
 * how-you-work card's "Not really". A tap saying one would be offered twice.
 */
const CARDS_OWN = ['something else', 'not really'];

/** A tap as it's compared: in small letters, with no full stop or exclamation mark at its end. */
const plainOf = (tap: string): string => tap.toLowerCase().replace(/[.!…]+$/, '');

/**
 * The model's taps a card can offer: each a few words and said once, and at most as many as it
 * shows. Fewer than two are none, as a list of one is less use than the card's own list, made for
 * any question.
 */
function tapsKept(taps: readonly string[], most: number): string[] {
  const kept: string[] = [];
  for (const tap of taps.map((each) => saidOf(each, LONGEST_TAP) ?? '')) {
    const plain = plainOf(tap);
    if (tap === '' || CARDS_OWN.includes(plain)) continue;
    if (kept.some((each) => plainOf(each) === plain)) continue;
    kept.push(tap);
  }
  return kept.length < FEWEST_TAPS ? [] : kept.slice(0, most);
}
