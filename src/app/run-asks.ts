import type { AskedField } from '../agent/loop';
import type { Step } from '../engine/plan';
import type { Field } from '../page/snapshot/fields';
import type { Profile } from '../profiles/profile';
import type { QueueItem } from '../queue/item';
import { wordsOf } from '../queue/questions';
import { toldAsksOf, type Told } from './applications/start-questions';
import { askedBy } from './panel/run-words';

/*
 * What a queued run stops for (SPEC 4.14: in the batch queue, what's missing is asked before the
 * batch starts): an open question on its page that the step before the start never read, on a
 * later page or a form its board doesn't give, which the step would have asked (`toldAsksOf`): a
 * piece an entry lacks, or the application's capture card. The run stops for them once code has
 * filled the rest, so the side panel asks them at "Go to it"; carried on, the run answers them.
 * An application has one capture card at most, as on the side panel: the step's, where it read the
 * form, or the one its first stop asked, which the row keeps for the runs after it.
 */

/** What a run's stops are worked out from. */
export interface RunAsking {
  /** The application, for its job: a why for it counts; and whether a stop asked its capture. */
  item: QueueItem;
  /** What they've told fillfree, and the kinds they turned off, read afresh at each page. */
  told: () => Promise<Told>;
  /** The profile its runs fill from. */
  profile: () => Promise<Profile | undefined>;
  /**
   * The form the step read before the start, from the job's board (`questionsOf`): none where the
   * board gives none. Read once a run; where it can't be read, nothing counts as read.
   */
  read: () => Promise<readonly Field[] | undefined>;
  /** Keeps on the row that a stop asked the application's capture card. */
  keepCapture: () => Promise<unknown>;
  /** The day, for the months a skill check gives the resume's span of a skill. */
  today?: () => Date;
}

/**
 * The run's stops: given a page's plan, the questions on it to stop for, in the page's order, by
 * their fields, each as the side panel words it (`askedBy`) and once however many fields ask it.
 * None where what they've told fillfree can't be read.
 */
export function runAsks({
  item,
  told,
  profile,
  read,
  keepCapture,
  today = () => new Date(),
}: RunAsking) {
  let readOnce: Promise<{ words: ReadonlySet<string>; form: boolean }> | undefined;
  const readBefore = () => {
    readOnce ??= read().then(
      (fields = []) => ({
        words: new Set(fields.map((field) => wordsOf(askedBy(field)))),
        form: fields.length > 0,
      }),
      () => ({ words: new Set<string>(), form: false }),
    );
    return readOnce;
  };
  let captured = item.captureAsked === true;
  return async (steps: readonly Step[]): Promise<AskedField[]> => {
    if (!steps.some(({ by }) => by === 'model')) return [];
    const [theirs, known, before] = await Promise.all([
      told().catch(() => undefined),
      profile().catch(() => undefined),
      readBefore(),
    ]);
    if (theirs === undefined) return [];
    // Only what the step never read: one it read was asked there, or answered, skipped or left.
    const unread = steps.filter(({ field }) => !before.words.has(wordsOf(askedBy(field))));
    const { pieces, captures } = toldAsksOf(
      [{ id: item.id, steps: unread }],
      [item],
      theirs,
      known,
      today(),
    );
    // The step chose the application's capture from the form it read, if any; and a stop that
    // asked one asks no other, here or on a page after.
    const capturing = before.form || captured ? [] : captures;
    const asked = new Set([...pieces, ...capturing].map(({ question }) => question));
    const questions = new Map<string, AskedField>();
    for (const { field } of unread) {
      const words = askedBy(field);
      if (asked.has(words) && !questions.has(words)) questions.set(words, { id: field.id, words });
    }
    if (capturing.length > 0) {
      captured = true;
      // Unkept, a carried-on run may ask another: the run still stops for this one.
      await keepCapture().catch(() => undefined);
    }
    return [...questions.values()];
  };
}
