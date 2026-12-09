import { z } from 'zod';
import { buildMessages } from '../ai/prompt';
import type { Task } from '../ai/run-task';
import { kindFromWording, QUESTION_KINDS, type QuestionKind } from './kinds';

/**
 * What the model says of a question whose wording doesn't say its kind. Plain, with no lengths
 * or counts: strict structured outputs refuse those, and one tap too many would lose the kind
 * the model got right. The taps are held to them in code (`tapsKept`).
 */
export const ModelSort = z.object({
  kind: z.enum(QUESTION_KINDS),
  taps: z.array(z.string()),
});
export type ModelSort = z.infer<typeof ModelSort>;

/**
 * A question sorted: its kind, and where the model sorted it, the short answers its card offers
 * to tap, two to four or none. `asked` says whether a request was made for it.
 */
export type Sorted =
  | { kind: QuestionKind; asked: false }
  | { kind: QuestionKind; asked: true; taps: readonly string[] };

const SYSTEM =
  'You sort one question from a job application form, and suggest how a person could start ' +
  'their answer. Its kind is one of: a-time-when (asks for a story from their past), ' +
  'how-you-work (how they approach their work), why (why this job or company, what they want), ' +
  'opinion (their view on something), skill-check (tests what they know or can do), about-you ' +
  '(who they are), sensitive (the right to work, sponsorship, pay, start date, health, ' +
  'identity, a record) or factual (a plain fact about them). The taps are two to four short ' +
  'starts a person could tap, each a few words in their own voice. For a-time-when, each is a ' +
  'moment the story could be about, such as "A launch that slipped". For how-you-work, each is ' +
  'something they could use it for, such as "Planning a route". Never an answer to a sensitive ' +
  'question: for one, give the kind alone with generic taps.';

/** The one request for a question code couldn't sort: its kind and its taps (SPEC 4.14). */
export function sortTask(question: string): Task<ModelSort> {
  return {
    name: 'sort a question',
    // A light task: Chrome's built-in AI takes it where it's ready, to save free requests.
    needs: { structured: true, inputTokens: 300 + Math.ceil(question.length / 3) },
    async run(provider, signal) {
      const answer = await provider.structured({
        messages: buildMessages({
          system: SYSTEM,
          task: 'Give the question above its kind, and two to four taps for its card.',
          pages: [{ source: 'a question on an application form', text: question }],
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
 * A question's kind (SPEC 4.14, "Sorting each question"): from its wording, with no request; or
 * else from the person's AI, in the one request that also suggests its taps (`ask` runs it).
 * Nothing where that request fails: the card asks in its general way. A question the model calls
 * sensitive is kept as one, and offered no taps: none is ever suggested for it (SPEC 2.4).
 */
export async function sortQuestion(
  question: string,
  ask: (task: Task<ModelSort>) => Promise<ModelSort>,
): Promise<Sorted | undefined> {
  const kind = kindFromWording(question);
  if (kind !== undefined) return { kind, asked: false };
  const sorted = await ask(sortTask(question)).catch(() => undefined);
  if (sorted === undefined) return undefined;
  return {
    kind: sorted.kind,
    asked: true,
    taps: sorted.kind === 'sensitive' ? [] : tapsKept(sorted.taps),
  };
}

/** The most taps a card offers, the fewest worth offering, and the most characters in one. */
const MOST_TAPS = 4;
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
 * The model's taps a card can offer: each a few words and said once, and at most four. Fewer than
 * two are none, as a list of one is less use than the card's own list, made for any question.
 */
function tapsKept(taps: readonly string[]): string[] {
  const kept: string[] = [];
  for (const tap of taps.map((each) => each.trim())) {
    const plain = plainOf(tap);
    if (tap === '' || tap.length > LONGEST_TAP || CARDS_OWN.includes(plain)) continue;
    if (kept.some((each) => plainOf(each) === plain)) continue;
    kept.push(tap);
  }
  return kept.length < FEWEST_TAPS ? [] : kept.slice(0, MOST_TAPS);
}
