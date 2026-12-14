import { z } from 'zod';
import { buildMessages } from '../ai/prompt';
import type { Task } from '../ai/run-task';
import { logger } from '../lib/logger';

/**
 * Ways of working a person could tap on a how-you-work question about a way of working, as the
 * model suggests them (SPEC 4.14: taps for "what (tools or methods), what for"; DESIGN 6, "What
 * they do, from their AI"): things they might do, and what for. Plain, with no lengths or counts,
 * as strict structured outputs want: code holds them (`waysHeld`).
 */
export const ModelWays = z.object({ does: z.array(z.string()), uses: z.array(z.string()) });
export type ModelWays = z.infer<typeof ModelWays>;

const SYSTEM =
  'You read one question from a job application form about how a person works, and suggest taps ' +
  'they could pick to say what they do. "does" is two to four things a person might do, each a ' +
  'few words that follow "I", starting with the verb, such as "Sort by deadline" or "Ask what ' +
  'matters most". "uses" is two to four things that way of working is for, each a few words ' +
  'starting with a word ending in "ing", such as "Keeping a launch on time". Make them differ ' +
  'from one another, and never repeat the question.';

/** The one request for a way-of-working question's taps, light, as the question alone is sent. */
export function waysTask(question: string): Task<ModelWays> {
  return {
    // Shown in Usage as "Suggest ways of working".
    name: 'suggest ways of working',
    // A light task: Chrome's built-in AI takes it where it's ready, to save free requests.
    needs: { structured: true, inputTokens: 300 + Math.ceil(question.length / 3) },
    async run(provider, signal) {
      const answer = await provider.structured({
        messages: buildMessages({
          system: SYSTEM,
          task: 'Suggest what a person might do, and what for, on the question above.',
          pages: [{ source: 'a question on an application form', text: question }],
        }),
        name: 'work_ways',
        schema: ModelWays,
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
 * The most taps of each kind the card offers, the fewest things to do worth offering, and the
 * most characters in one.
 */
const MOST = 4;
const FEWEST_DOES = 2;
const LONGEST = 40;

/**
 * A first word that says a thing done is going on, not done ("Sorting…"), which can't follow "I";
 * not a verb that only ends in "ing" ("Bring", "String").
 */
const GOING_ON =
  /^(?!(?:bring|ring|sing|sting|string|swing|spring|fling|cling|wring)\b)\p{L}+ing\b/iu;

const plain = (words: string) =>
  words
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * What the card offers of what the model suggested, each a few words and said once, four at most,
 * never the question itself, nor "Not really", which the card adds.
 */
function held(taps: readonly string[], question: string, keep: (tap: string) => boolean) {
  const asked = plain(question);
  const seen = new Set<string>();
  return taps
    .map((tap) =>
      tap
        .trim()
        .replace(/\s+/g, ' ')
        .replace(/[.!]+$/, ''),
    )
    .filter((tap) => {
      const key = plain(tap);
      if (tap === '' || tap.length > LONGEST || key === asked || seen.has(key)) return false;
      if (key === 'not really' || !keep(tap)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, MOST);
}

/**
 * The things to do and the uses the card offers, held so the draft's sentence reads: a thing to
 * do follows "I", so a leading "I" is taken off, and one whose first word ends in "ing" is left
 * out ("Sorting by deadline" would say "I sorting…"). A use follows ", for", so a leading "For" is
 * taken off, and only one whose first word ends in "ing" is kept ("To keep the crew calm" would
 * say "for to keep…"). None to do where fewer than two are left: the card then asks about the way
 * of working as it does without them.
 */
export function waysHeld(
  { does, uses }: ModelWays,
  question: string,
): { does: string[]; uses: string[] } {
  const kept = held(
    does.map((tap) => tap.trim().replace(/^I\s+/i, '')),
    question,
    (tap) => !GOING_ON.test(tap),
  );
  if (kept.length < FEWEST_DOES) return { does: [], uses: [] };
  const capital = (tap: string) => tap.charAt(0).toUpperCase() + tap.slice(1);
  return {
    does: kept.map(capital),
    uses: held(
      uses.map((tap) => tap.trim().replace(/^for\s+/i, '')),
      question,
      (tap) => GOING_ON.test(tap),
    ).map(capital),
  };
}

/**
 * Ways of working for a question from the person's AI (`ask` runs the request), held in code.
 * None where it fails or there's no AI: the card then asks about the way of working in a line.
 */
export async function waysFor(
  question: string,
  ask: (task: Task<ModelWays>) => Promise<ModelWays>,
): Promise<{ does: string[]; uses: string[] }> {
  const suggested = await ask(waysTask(question)).catch((error: unknown) => {
    logger.warn('Panel: their AI couldn’t suggest ways of working', error);
    return undefined;
  });
  return suggested === undefined ? { does: [], uses: [] } : waysHeld(suggested, question);
}
