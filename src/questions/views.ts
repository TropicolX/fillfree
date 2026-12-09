import { z } from 'zod';
import { buildMessages } from '../ai/prompt';
import type { Task } from '../ai/run-task';

/**
 * Views a person could hold on an opinion question, as the model suggests them (SPEC 4.14,
 * "Opinion: options to pick from"). Plain, with no lengths or counts, as strict structured outputs
 * want: code holds them (`viewsHeld`).
 */
export const ModelViews = z.object({ views: z.array(z.string()) });
export type ModelViews = z.infer<typeof ModelViews>;

const SYSTEM =
  'You read one opinion question from a job application form and suggest two to four different ' +
  'views a person could hold on it, for them to pick the one closest to their own. Each is a few ' +
  'words in the first person or as a plain stance, such as "For it, with limits" or "Fewer steps ' +
  'to book". Make them differ from one another, and never repeat the question. Where a word ' +
  'about the person would show their gender, as Spanish "convencido" or "convencida" would, ' +
  'word it so it doesn’t.';

/** The one request for an opinion question's views, light, as the question alone is sent. */
export function viewsTask(question: string): Task<ModelViews> {
  return {
    name: 'suggest views',
    // A light task: Chrome's built-in AI takes it where it's ready, to save free requests.
    needs: { structured: true, inputTokens: 250 + Math.ceil(question.length / 3) },
    async run(provider, signal) {
      const answer = await provider.structured({
        messages: buildMessages({
          system: SYSTEM,
          task: 'Suggest two to four views on the question above.',
          pages: [{ source: 'a question on an application form', text: question }],
        }),
        name: 'opinion_views',
        schema: ModelViews,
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

/** The most views the card offers, and the most characters in one. */
const MOST_VIEWS = 4;
const LONGEST_VIEW = 60;

const plain = (words: string) =>
  words
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * What the card offers of what the model suggested: each a few words, said once, four at most,
 * and never the question itself, nor its "something else", which the card adds.
 */
export function viewsHeld(views: readonly string[], question: string): string[] {
  const asked = plain(question);
  const seen = new Set<string>();
  return views
    .map((view) => view.trim().replace(/\s+/g, ' '))
    .filter((view) => {
      const key = plain(view);
      if (view === '' || view.length > LONGEST_VIEW || key === asked || seen.has(key)) return false;
      if (key === 'something else') return false;
      seen.add(key);
      return true;
    })
    .slice(0, MOST_VIEWS);
}

/**
 * Views for an opinion question from the person's AI (`ask` runs the request), held in code.
 * None where it fails or there's no AI: the card then asks for their view in a line.
 */
export async function viewsFor(
  question: string,
  ask: (task: Task<ModelViews>) => Promise<ModelViews>,
): Promise<string[]> {
  const suggested = await ask(viewsTask(question)).catch(() => undefined);
  return suggested === undefined ? [] : viewsHeld(suggested.views, question);
}
