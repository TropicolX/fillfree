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
 */

/** What a run's stops are worked out from. */
export interface RunAsking {
  /** The application, for its job: a why for it counts. */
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
  /** The day, for the months a skill check gives the resume's span of a skill. */
  today?: () => Date;
}

/**
 * The run's stops: given a page's plan, the questions on it to stop for, in the page's order, as
 * the side panel words them (`askedBy`). None where what they've told fillfree can't be read.
 */
export function runAsks({ item, told, profile, read, today = () => new Date() }: RunAsking) {
  let readOnce: Promise<ReadonlySet<string>> | undefined;
  const readBefore = () => {
    readOnce ??= read().then(
      (fields) => new Set((fields ?? []).map((field) => wordsOf(askedBy(field)))),
      () => new Set<string>(),
    );
    return readOnce;
  };
  return async (steps: readonly Step[]): Promise<string[]> => {
    if (!steps.some(({ by }) => by === 'model')) return [];
    const [theirs, known, before] = await Promise.all([
      told().catch(() => undefined),
      profile().catch(() => undefined),
      readBefore(),
    ]);
    if (theirs === undefined) return [];
    // Only what the step never read: one it read was asked there, or answered, skipped or left.
    const unread = steps.filter(({ field }) => !before.has(wordsOf(askedBy(field))));
    const { pieces, captures } = toldAsksOf(
      [{ id: item.id, steps: unread }],
      [item],
      theirs,
      known,
      today(),
    );
    const asked = new Set([...pieces, ...captures].map(({ question }) => question));
    return [
      ...new Set(
        unread.map(({ field }) => askedBy(field)).filter((question) => asked.has(question)),
      ),
    ];
  };
}
