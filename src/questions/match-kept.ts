import { z } from 'zod';
import { buildMessages } from '../ai/prompt';
import type { Task } from '../ai/run-task';

/*
 * Matching a question to an answer kept from an earlier form, where the two are asked in other
 * words (SPEC 4.2's saved answers "reused by autofill and Ask AI"; SPEC 2.3's light tasks;
 * DESIGN 7, "Earlier answers to a question asked another way"). Questions only: no answer goes
 * to the model.
 */

/**
 * What the model says: each question on the form now that an earlier one asks the same as, paired
 * with it, by their numbers in the lists it was given. Plain, with no lengths or counts, as
 * strict structured outputs want: the pairs are held to the lists in code (`pairsKept`).
 */
export const ModelMatch = z.object({
  same: z.array(z.object({ now: z.number().int(), earlier: z.number().int() })),
});
export type ModelMatch = z.infer<typeof ModelMatch>;

const SYSTEM =
  'You compare questions from job application forms. Some are on the form a person is filling ' +
  'in now. The others are questions they answered on earlier forms. For each question now, find ' +
  'the earlier question, if any, that asks for the same answer, so the person can be offered what ' +
  'they wrote then. Two questions ask for the same answer when one answer would fit both as it ' +
  'was written, apart from the name of the company. A question that asks for something narrower, ' +
  'wider or different is not the same, even on the same subject. Leave out every question now ' +
  'that no earlier question asks the same as. Pair each earlier question with one question now ' +
  'at most.';

const numbered = (questions: readonly string[]) =>
  questions.map((question, index) => `${String(index + 1)}. ${question}`).join('\n');

/** The one request that matches a form's questions to the questions of answers kept before. */
export function matchTask(now: readonly string[], earlier: readonly string[]): Task<ModelMatch> {
  const asked = [...now, ...earlier].reduce((sum, question) => sum + question.length, 0);
  return {
    // Shown in Settings, "Usage", as "Match a question to an earlier answer".
    name: 'match a question to an earlier answer',
    // A light task: Chrome's built-in AI takes it where it's ready, to save free requests.
    needs: { structured: true, inputTokens: 400 + Math.ceil(asked / 3) },
    async run(provider, signal) {
      const answer = await provider.structured({
        messages: buildMessages({
          system: SYSTEM,
          task:
            'Pair each numbered question now with the numbered earlier question that asks for ' +
            'the same answer, where one does.',
          pages: [
            { source: 'the questions on the form now', text: numbered(now) },
            { source: 'the questions answered on earlier forms', text: numbered(earlier) },
          ],
        }),
        name: 'question_match',
        schema: ModelMatch,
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
 * The model's pairs held to the lists: each number one of a list's, each question now paired once
 * and each earlier question once, the first pair for either kept.
 */
function pairsKept(
  { same }: ModelMatch,
  now: readonly string[],
  earlier: readonly string[],
): Map<string, string> {
  const pairs = new Map<string, string>();
  const taken = new Set<string>();
  for (const pair of same) {
    const question = now[pair.now - 1];
    const before = earlier[pair.earlier - 1];
    if (question === undefined || before === undefined) continue;
    if (pairs.has(question) || taken.has(before)) continue;
    pairs.set(question, before);
    taken.add(before);
  }
  return pairs;
}

/**
 * Each question now that an earlier question asks the same as, to that earlier question, from the
 * person's AI in one request (`ask` runs it). None asked where either list is empty. Where the
 * request fails, it fails: the caller says so and offers nothing.
 */
export async function matchKept(
  now: readonly string[],
  earlier: readonly string[],
  ask: (task: Task<ModelMatch>) => Promise<ModelMatch>,
): Promise<Map<string, string>> {
  if (now.length === 0 || earlier.length === 0) return new Map();
  return pairsKept(await ask(matchTask(now, earlier)), now, earlier);
}
