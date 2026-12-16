import type { Stage } from '../../tracker/record';
import type { Card } from './board';
import { dueAcross } from './due-steps';
import { dueOf } from './next-steps';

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

/** What the line counts: those in play, else those sent so far, else those saved. */
export type Counted = 'play' | 'sent' | 'saved';

/** The line's words after its number, by what it counts. */
export const COUNTED_WORDS: Record<Counted, string> = {
  play: 'in play',
  sent: 'sent so far',
  saved: 'saved',
};

/** The sentence where no step has a day: what the line counts. */
const COUNTED_SENTENCE: Record<Counted, string> = {
  play: 'Sent and still open, from Applied to Offer.',
  sent: 'Sent by fillfree or by you, each closed since.',
  saved: 'Saved to apply to.',
};

/**
 * What the line counts, and how many: the applications in play, else those past Saved (sent, and
 * closed since), else those saved. Never none: with no applications the head is the empty state.
 */
export function countedOf(cards: readonly Pick<Card, 'stage'>[]): {
  counted: Counted;
  count: number;
} {
  const play = cards.filter(({ stage }) => OPEN.has(stage)).length;
  if (play > 0) return { counted: 'play', count: play };
  const past = cards.filter(({ stage }) => stage !== 'saved').length;
  if (past > 0) return { counted: 'sent', count: past };
  return { counted: 'saved', count: cards.length };
}

/**
 * The week's sent applications in words, against the goal where there's one ("2 of 10 sent this
 * week", "Goal met: 10 of 10 sent this week"); without one, nothing where none is sent.
 */
export function weekWords(sent: number, goal: number | null, locale?: string): string | undefined {
  const count = sent.toLocaleString(locale);
  if (goal === null) return sent === 0 ? undefined : `${count} sent this week`;
  const said = `${count} of ${goal.toLocaleString(locale)} sent this week`;
  return sent >= goal ? `Goal met: ${said}` : said;
}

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
  locale?: string,
): string {
  const [soonest] = dueAcross(cards);
  const day = soonest === undefined ? undefined : dueOf(soonest.step, now, locale);
  if (soonest === undefined || day === undefined) return COUNTED_SENTENCE[counted];
  const words = stepWords(soonest.step.words);
  // A step that ends in its own mark, or cut with "…", takes no stop after it.
  return `Next: ${words}${/[…?!]$/u.test(words) ? '' : '.'} ${day.words}.`;
}
