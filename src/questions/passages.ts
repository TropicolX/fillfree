import { z } from 'zod';
import { buildMessages } from '../ai/prompt';
import type { Task } from '../ai/run-task';
import { piecesIn } from './gaps';

/*
 * The stories in something the person wrote (SPEC 4.14's stocking up: "pasting old cover
 * letters, past answers, recommendations or reviews for fillfree to pull stories from"). Their AI
 * picks the passages that tell something that happened, and code keeps only those in what was
 * pasted, word for word; with no AI, or none it found, the paragraphs that say how something
 * ended or give a figure for something that happened. A passage is always their text, never fillfree's, read back as chips for
 * the person to keep or skip.
 */

/** The passages the model picked. Plain, as strict structured outputs want: code holds them. */
export const ModelPassages = z.object({ passages: z.array(z.string()) });
export type ModelPassages = z.infer<typeof ModelPassages>;

const SYSTEM =
  'You read something a person wrote or was given: a cover letter, an answer to an application ' +
  'question, a reference or a review. Find the passages that tell something that happened: what ' +
  'was going on, what was done, and how it turned out. Copy each passage exactly as written, a ' +
  'sentence or a few in a row, and never change, join or shorten it. Leave out what is only about ' +
  'the job, the company, hopes or qualities, with nothing that happened. Give at most five ' +
  'passages, or none.';

/** The one request that finds the stories in what was pasted. */
export function passagesTask(text: string): Task<ModelPassages> {
  return {
    name: 'find stories in writing',
    needs: { structured: true, inputTokens: 400 + Math.ceil(text.length / 3) },
    async run(provider, signal) {
      const answer = await provider.structured({
        messages: buildMessages({
          system: SYSTEM,
          task: 'Copy out the passages above that tell something that happened.',
          pages: [{ source: 'something the person wrote or was given', text }],
        }),
        name: 'story_passages',
        schema: ModelPassages,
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

/** The most passages offered, and the most characters in one: a story, not the whole letter. */
const MOST = 5;
const LONGEST = 1500;

/**
 * The fewest words a passage has, their AI's or code's: a story has more than one thing in it. A
 * fragment their AI returns ("and not one crossing was cancelled") is in the text but isn't one,
 * and a line such as "I worked with them at the harbour" says how something ended ("worked") in
 * `piecesIn`'s terms without telling anything.
 */
const FEWEST_WORDS = 12;

/** Common verbs in the past that don't end in "-ed". */
const PAST = [
  ...['ran', 'led', 'took', 'made', 'built', 'won', 'cut', 'grew', 'got', 'brought', 'found'],
  ...['gave', 'went', 'wrote', 'sold', 'kept', 'met', 'began', 'chose', 'caught', 'taught'],
  ...['fought', 'broke', 'drove', 'rose', 'fell', 'lost', 'paid', 'sent', 'told', 'became'],
  ...['did', 'held', 'saw', 'hit', 'beat'],
].join('|');

/**
 * The words after which a verb in the past is a quality or a span of years, not something that
 * happened: "a", "an" or "the" ("an experienced deck officer"), a "be" in the present ("I am
 * excited"), "have" ("I have led teams for six years") and "very" and the like.
 */
const NOT_AFTER = [
  ...['a', 'an', 'the'],
  ...['am', 'is', 'are', "i'm", "we're", "they're", "you're", 'be', 'been', 'being'],
  ...['have', 'has', 'having', "i've", "we've", "they've"],
  ...['very', 'highly', 'most', 'more', 'well'],
].join('|');

/**
 * Words in "-ed" that aren't something that happened wherever they are: "hundred", a figure, and
 * the qualities cover letters claim ("skilled and experienced", "Licensed deck officer",
 * "harbour-based").
 */
const NOT_PAST = [
  ...['hundred', 'experienced', 'skilled', 'qualified', 'licensed', 'certified', 'seasoned'],
  ...['motivated', 'dedicated', 'talented', 'based', 'detailed', 'interested', 'excited'],
  ...['accomplished', 'committed', 'focused', 'organised', 'organized', 'oriented', 'educated'],
].join('|');

/** Something that happened: a verb in the past, in "-ed" ("flooded", "moved") or `PAST`. */
const HAPPENED = new RegExp(
  `(?<!\\b(?:${NOT_AFTER})\\s+)\\b(?:(?!(?:${NOT_PAST})\\b)[a-z]+[^e\\W]ed|${PAST})\\b`,
  'i',
);

/** Some text on one line, its spacing as one space each, as a pasted passage is compared. */
const flat = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** Whether a passage, on one line, is the length of a story: enough words, and not too long. */
const storySized = (passage: string): boolean =>
  passage.split(' ').length >= FEWEST_WORDS && passage.length <= LONGEST;

/**
 * What's offered of the passages the model picked: each found in what was pasted (spacing and
 * case aside) and given as it is there, so nothing fillfree or the model wrote, not even its
 * casing, is offered as theirs; each story-sized, once, five at most.
 */
export function passagesHeld(passages: readonly string[], text: string): string[] {
  const pasted = flat(text);
  const lower = pasted.toLowerCase();
  const held: string[] = [];
  for (const picked of passages.map(flat)) {
    const key = picked.toLowerCase();
    const at = lower.indexOf(key);
    const theirs = at < 0 ? '' : pasted.slice(at, at + picked.length);
    // Not there, or there but where a change of case changed its length: left out.
    if (at < 0 || theirs.toLowerCase() !== key) continue;
    if (!storySized(theirs) || held.includes(theirs)) continue;
    held.push(theirs);
    if (held.length === MOST) break;
  }
  return held;
}

/**
 * The passages found in code, with no AI: the paragraphs that say how something ended, or give a
 * figure for something that happened (`piecesIn`, `HAPPENED`), of twelve words or more, five at
 * most. A figure alone is no story: a cover letter's "six years on the harbour ferries" has one.
 * Paragraphs are split at blank lines, or at line breaks where there are none.
 */
export function passagesIn(text: string): string[] {
  const breaks = /\n\s*\n/.test(text) ? /\n\s*\n/ : /\n/;
  return text
    .split(breaks)
    .map(flat)
    .filter((passage) => {
      const has = piecesIn(passage);
      const happened = HAPPENED.test(passage.replace(/[‘’]/g, "'"));
      return storySized(passage) && (has.has('ending') || (has.has('number') && happened));
    })
    .slice(0, MOST);
}

/**
 * The stories found in what was pasted, as passages of it: their AI's (`ask` runs the request),
 * held to the text, where it found any; else the paragraphs code finds, as with no AI.
 */
export async function storiesIn(
  text: string,
  ask: (task: Task<ModelPassages>) => Promise<ModelPassages>,
): Promise<string[]> {
  const picked = await ask(passagesTask(text)).catch(() => undefined);
  const held = picked === undefined ? [] : passagesHeld(picked.passages, text);
  return held.length > 0 ? held : passagesIn(text);
}
