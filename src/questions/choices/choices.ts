import { storyKindOf } from '../themes';
import { AFTER, QUIETER, type Four, type Steps } from './by-theme';
import { FOR_ANYONE } from './for-anyone';
import { BY_WORK, type LineOfWork } from './line-of-work';
import type { Moments } from './suggested';

/** The choices at one step: the four shown, and the four "Something else" brings. */
export interface StepChoices {
  first: Four;
  other: readonly string[];
}

/** What's known of the story so far. */
interface Told {
  /** The line of work where it happened. */
  work?: LineOfWork | undefined;
  /** What they tapped at the first step, where they have. */
  about?: string | undefined;
}

/**
 * What someone can tap at each step of a story told for a question, in fillfree's own words. What it
 * was about is from their line of work, where that's known (`workAt`), and could be anyone's where
 * it isn't. Once they've tapped one of the quieter moments ("I disagreed but went along with it"),
 * the steps after it start with the quieter choices too, as those are written to go with it.
 */
export function ownChoices(
  question: string,
  { work, about }: Told = {},
): Record<keyof Steps, StepChoices> {
  const kind = storyKindOf(question);
  const quieter = QUIETER[kind];
  const isQuiet = quieter.about.some((each) => each === about);
  const after = (step: 'did' | 'ended'): StepChoices =>
    isQuiet
      ? { first: quieter[step], other: AFTER[kind][step] }
      : { first: AFTER[kind][step], other: quieter[step] };
  return {
    about: { first: (work === undefined ? FOR_ANYONE : BY_WORK[work])[kind], other: quieter.about },
    did: after('did'),
    ended: after('ended'),
  };
}

/** The four of these that aren't shown already. */
const besides = (shown: Four, others: readonly string[]) =>
  others.filter((each) => !shown.includes(each)).slice(0, 4);

/**
 * The same, with what their AI suggested (`momentsFor`) where it has answered. Its moments come
 * first, and one that's tapped goes on with its own next steps, with fillfree's behind "Something
 * else". Where it answered with the card already up, the first step keeps fillfree's four, as a
 * choice never changes under a finger, and theirs are what "Something else" brings.
 */
export function choicesFor(
  question: string,
  { theirs, isLate = false, ...told }: Told & { theirs?: Moments | undefined; isLate?: boolean },
): Record<keyof Steps, StepChoices> {
  const own = ownChoices(question, told);
  if (theirs === undefined) return own;
  const [one, two, three, four] = theirs;
  const abouts: Four = [one.about, two.about, three.about, four.about];
  const moment = theirs.find(({ about }) => about === told.about);
  const after = (step: 'did' | 'ended'): StepChoices =>
    moment === undefined
      ? own[step]
      : {
          first: moment[step],
          other: besides(moment[step], [...own[step].first, ...own[step].other]),
        };
  return {
    about: isLate
      ? {
          first: own.about.first,
          other: besides(own.about.first, [...abouts, ...own.about.other]),
        }
      : { first: abouts, other: own.about.other },
    did: after('did'),
    ended: after('ended'),
  };
}
