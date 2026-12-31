import type { Topic } from '../engine/classify';
import { keptWords } from '../engine/kept-words';
import { plan, type Answers, type Step } from '../engine/plan';
import type { Field } from '../page/snapshot/fields';
import type { QueueItem } from './item';

/*
 * The queue's questions before it starts (SPEC 4.9). Each waiting application's form
 * is read from its board, with no tab open, and planned with what the person has told fillfree.
 * What only the person can answer, which would stop a run partway, is gathered here, each
 * question once however many applications ask it, so it can all be asked before the first runs.
 * Open questions aren't among them: each form's plan is given whole (`planned`), for what the
 * person's stories and notes answer (SPEC 4.14). Nor are assessments: they're done on the page,
 * by the person (SPEC 2.4).
 */

/** Why a question is the person's: never guessed, a value the profile lacks, or one that won't fit. */
export type PersonsWhy = 'never-guessed' | 'missing' | 'no-fit' | 'no-code';

/** A question only the person can answer, and the queued applications that ask it. */
export interface Asked {
  /** The question, as the first application asking it words it. */
  field: Field;
  topic: Topic;
  why: PersonsWhy;
  /** It's on a job or a course they have or had, so no answer saved for the next one says it. */
  isPast?: true;
  /** Whether any of them must have it answered to be sent. */
  required: boolean;
  /** The queued applications asking it, by their IDs, the first added first. */
  from: string[];
  /**
   * The words an answer to it is kept under, for its runs to fill it with (`keptWords`). Left
   * out where none can be kept for it: a box to tick, or one of two fields a form asks in the
   * same words. Asked before, its answer couldn't be used, so it's asked as its run comes to it.
   */
  keptAs?: string;
}

/** A waiting application's form as read before the start, planned with what the person told. */
export interface Planned {
  /** The queued application, by its ID. */
  id: string;
  steps: readonly Step[];
}

/** What's to be asked before a queue starts. */
export interface BeforeStarting {
  asked: Asked[];
  /** Each application whose form was read, planned, in the queue's order. */
  planned: Planned[];
  /**
   * The applications whose form can't be read before it's opened, by their IDs: a board that
   * doesn't give its forms, or an employer's own page. Their questions come as each runs.
   */
  unread: string[];
}

/** What reading the queue's questions needs. */
export interface QuestionSources {
  /** A job's form, read from its board where the board gives it (`questionsOf`). */
  formOf: (address: string) => Promise<readonly Field[] | undefined>;
  /**
   * What the person has told fillfree, for a queued application's job: with where it's posted,
   * and where fillfree found it, as its run fills with them.
   */
  answersFor: (item: QueueItem) => Promise<Answers>;
}

/** A question's words as asked, so two forms asking it the same way ask it once. */
export const wordsOf = (label: string) =>
  label
    .toLowerCase()
    .replace(/[\s*:?.]+$/u, '')
    .replace(/\s+/gu, ' ')
    .trim();

/** The questions only the person can answer, across the waiting applications. */
export async function beforeStarting(
  waiting: readonly QueueItem[],
  { formOf, answersFor }: QuestionSources,
): Promise<BeforeStarting> {
  const asked = new Map<string, Asked>();
  const planned: Planned[] = [];
  const unread: string[] = [];
  for (const item of waiting) {
    const form = await formOf(item.address).catch(() => undefined);
    if (form === undefined || form.length === 0) {
      unread.push(item.id);
      continue;
    }
    // A job whose answers can't be read is left to ask as it runs, as one whose form can't be.
    const answers = await answersFor(item).catch(() => undefined);
    if (answers === undefined) {
      unread.push(item.id);
      continue;
    }
    const steps = plan(form, answers);
    planned.push({ id: item.id, steps });
    for (const step of steps) {
      if (step.by !== 'person' || step.why === 'assessment') continue;
      // A past job's "Start date" isn't the one another form asks in the same words.
      const isPast = step.isPast === true;
      const key = `${step.topic}|${String(isPast)}|${wordsOf(step.field.label)}`;
      const keptAs = keptWords(step.field, form);
      const known = asked.get(key);
      if (known === undefined) {
        asked.set(key, {
          field: step.field,
          topic: step.topic,
          why: step.why,
          ...(isPast ? { isPast } : {}),
          required: step.field.required,
          from: [item.id],
          ...(keptAs === undefined ? {} : { keptAs }),
        });
      } else {
        // Required where any asking of it is, a form's second asking included.
        known.required ||= step.field.required;
        if (!known.from.includes(item.id)) known.from.push(item.id);
        // An answer kept for one form's asking of it is filled into every form that can take it.
        if (keptAs !== undefined) known.keptAs ??= keptAs;
      }
    }
  }
  return { asked: [...asked.values()], planned, unread };
}
