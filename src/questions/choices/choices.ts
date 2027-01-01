import { storyKindOf } from '../themes';
import { AFTER, QUIETER, type Four, type Steps } from './by-theme';
import { FOR_ANYONE } from './for-anyone';
import { BY_WORK, type LineOfWork } from './line-of-work';
import type { Moment } from './suggested';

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
const besides = (shown: readonly string[], others: readonly string[]) =>
  others.filter((each) => !shown.includes(each)).slice(0, 4);

/**
 * The same, with what their AI suggested (`momentsFor`) among them. The first step shows two of its
 * moments, which are easier to picture, and two of fillfree's, which are true of more people; the
 * rest of its moments are behind "Something else". A moment of its own that's tapped goes on with
 * the steps written for it. Where it answered with the card already up, the four shown stay
 * fillfree's, as a choice never changes under a finger, and its moments are behind "Something else".
 */
export function choicesFor(
  question: string,
  { theirs = [], isLate = false, ...told }: Told & { theirs?: readonly Moment[]; isLate?: boolean },
): Record<keyof Steps, StepChoices> {
  const own = ownChoices(question, told);
  const abouts = theirs.map(({ about }) => about);
  const [one, two] = isLate ? [] : abouts;
  const [first, second, third] = own.about.first;
  const shown: Four =
    one === undefined
      ? own.about.first
      : two === undefined
        ? [one, first, second, third]
        : [one, two, first, second];
  const moment = theirs.find(({ about }) => about === told.about);
  const after = (step: 'did' | 'ended'): StepChoices =>
    moment === undefined
      ? own[step]
      : {
          first: moment[step],
          other: besides(moment[step], [...own[step].first, ...own[step].other]),
        };
  const quieter = besides(shown, [...besides(shown, abouts).slice(0, 2), ...own.about.other]);
  // What they tapped is still there when they're back at it, whatever has come since.
  const tapped = own.about.other.find(
    (each) => each === told.about && ![...shown, ...quieter].includes(each),
  );
  return {
    about: {
      first: shown,
      other: tapped === undefined ? quieter : [...quieter.slice(0, 3), tapped],
    },
    did: after('did'),
    ended: after('ended'),
  };
}
