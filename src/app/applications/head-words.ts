import type { Stage } from '../../tracker/record';
import type { Card } from './board';
import { dueAcross } from './due-steps';
import { dueOf } from './next-steps';
import { writtenIn } from '../../lib/written-in';

/*
 * What the Applications head says (DESIGN 7, "The Applications head" and "Lead with what's
 * there"): what's in play as its line, else what's been sent so far, else what's saved; the soonest
 * next step as its sentence, else what the line counts; and the week's sent applications under it,
 * against the weekly goal where there's one.
 */

/** The most characters of a step's words the sentence takes: a line, not a paragraph. */
const STEP_LONGEST = 80;

/** The stages of an application sent and still open. */
const OPEN: ReadonlySet<Stage> = new Set(['applied', 'screening', 'interviewing', 'offer']);

/**
 * The stages that say an application was sent, as the tracker has them: all but Saved and
 * Withdrawn.
 */
const SENT: ReadonlySet<Stage> = new Set([...OPEN, 'rejected']);

/**
 * What the line counts: those in play, else those sent so far, else those saved, else those
 * withdrawn before they were sent, as that's all there is.
 */
export type Counted = 'play' | 'sent' | 'saved' | 'withdrawn';

/** The line's words after its number, by what it counts. */
export const COUNTED_WORDS: Record<Counted, string> = {
  play: 'in play',
  sent: 'sent so far',
  saved: 'saved',
  withdrawn: 'withdrawn',
};

/** The sentence where no step has a day: what the line counts. */
const COUNTED_SENTENCE: Record<Counted, string> = {
  play: 'Sent and still open, from Applied to Offer.',
  sent: 'Sent by fillfree or by you, none in play now.',
  saved: 'Saved to apply to.',
  withdrawn: 'Withdrawn before they were sent.',
};

/**
 * What the line counts, and how many: the applications in play, else those sent (a day they went,
 * or a stage that says they did, as the tracker counts them), else those saved, else those
 * withdrawn before they were sent. Never none: with no applications the head is the empty state.
 */
export function countedOf(cards: readonly Pick<Card, 'stage' | 'day'>[]): {
  counted: Counted;
  count: number;
} {
  const play = cards.filter(({ stage }) => OPEN.has(stage)).length;
  if (play > 0) return { counted: 'play', count: play };
  const sent = cards.filter(({ stage, day }) => day.sent || SENT.has(stage)).length;
  if (sent > 0) return { counted: 'sent', count: sent };
  const saved = cards.filter(({ stage }) => stage === 'saved').length;
  if (saved > 0) return { counted: 'saved', count: saved };
  return { counted: 'withdrawn', count: cards.length };
}

/** The week's words around their count, so a head can draw the count as one that moves. */
export interface WeekParts {
  before: string;
  sent: number;
  after: string;
}

/**
 * The week's sent applications, against the goal where there's one ("2 of 10 sent this week",
 * "Goal met: 10 of 10 sent this week"), as the words before the count and after it; without one,
 * nothing where none is sent.
 */
export function weekParts(
  sent: number,
  goal: number | null,
  locale = writtenIn(),
): WeekParts | undefined {
  if (goal === null) return sent === 0 ? undefined : { before: '', sent, after: ' sent this week' };
  const after = ` of ${goal.toLocaleString(locale)} sent this week`;
  return { before: sent >= goal ? 'Goal met: ' : '', sent, after };
}

/** The week's sent applications in words, as `weekParts` has them. */
export function weekWords(
  sent: number,
  goal: number | null,
  locale = writtenIn(),
): string | undefined {
  const parts = weekParts(sent, goal, locale);
  return parts && `${parts.before}${parts.sent.toLocaleString(locale)}${parts.after}`;
}

/** Said where none is sent yet, on a head that says the week every week. */
export const NONE_SENT = 'None sent yet this week';

/**
 * The week as the Applications head says it, every week (DESIGN 7, "A head says how far you've
 * come"): "None sent yet this week" where none has gone, which the side panel leaves out, beside
 * the week's days ("The week as its days").
 */
export const weekSaid = (sent: number, goal: number | null, locale = writtenIn()): string =>
  weekWords(sent, goal, locale) ?? NONE_SENT;

/** A step's words to fit the sentence: cut at a word with "…", and with no stop of their own. */
function stepWords(words: string): string {
  const one = words.trim().replace(/\s+/g, ' ').replace(/\.+$/, '');
  return one.length <= STEP_LONGEST
    ? one
    : `${one.slice(0, STEP_LONGEST - 1).replace(/\s+\S*$/, '')}…`;
}

/**
 * The head's sentence: the soonest next step with a day, as its row says the day ("Next: Follow
 * up about the role. Due Dec 15."), else what the line counts.
 */
export function nextWords(
  cards: readonly Card[],
  now: number,
  counted: Counted,
  locale = writtenIn(),
): string {
  const [soonest] = dueAcross(cards);
  const day = soonest === undefined ? undefined : dueOf(soonest.step, now, locale);
  if (soonest === undefined || day === undefined) return COUNTED_SENTENCE[counted];
  const words = stepWords(soonest.step.words);
  // A step that ends in its own mark, or cut with "…", takes no stop after it.
  return `Next: ${words}${/[…?!]$/u.test(words) ? '' : '.'} ${day.words}.`;
}
