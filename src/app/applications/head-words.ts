import type { Stage } from '../../tracker/record';
import type { Card } from './board';
import { dueAcross } from './due-steps';
import { dueOf } from './next-steps';
import { writtenIn } from '../../lib/written-in';

/*
 * What the Applications head says (DESIGN 7, "The Applications head" and "Lead with what's
 * there"): what's in play as its line, else what's been sent so far, else what's saved, else what's
 * in the agent's queue; the soonest next step as its sentence, else what the line counts; and the
 * week's sent applications under it, against the weekly goal where there's one.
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
 * What the line counts: those in play, else those sent so far, else those saved, else those in the
 * agent's queue, else those withdrawn before they were sent, as that's all there is.
 */
export type Counted = 'play' | 'sent' | 'saved' | 'queued' | 'withdrawn';

/** The line's words after its number, by what it counts. */
export const COUNTED_WORDS: Record<Counted, string> = {
  play: 'in play',
  sent: 'sent so far',
  saved: 'saved',
  queued: 'in your queue',
  withdrawn: 'withdrawn',
};

/** The sentence where no step has a day: what the line counts. */
const COUNTED_SENTENCE: Record<Counted, string> = {
  play: 'Sent and still open, from Applied to Offer.',
  sent: 'Sent by fillfree or by you, none in play now.',
  saved: 'Saved to apply to.',
  queued: 'Each one shows up here once it’s sent.',
  withdrawn: 'Withdrawn before they were sent.',
};

/** How many have been sent: a day they went, or a stage that says they did. */
export const sentSoFar = (cards: readonly Pick<Card, 'stage' | 'day'>[]): number =>
  cards.filter(({ stage, day }) => day.sent || SENT.has(stage)).length;

/**
 * What the line counts, and how many: the applications in play, else those sent (a day they went,
 * or a stage that says they did, as the tracker counts them), else those saved, else those in the
 * queue, else those withdrawn before they were sent. Never none: with no applications, and none
 * queued, the head is the empty state.
 */
export function countedOf(
  cards: readonly Pick<Card, 'stage' | 'day'>[],
  queued = 0,
): {
  counted: Counted;
  count: number;
} {
  const play = cards.filter(({ stage }) => OPEN.has(stage)).length;
  if (play > 0) return { counted: 'play', count: play };
  const sent = sentSoFar(cards);
  if (sent > 0) return { counted: 'sent', count: sent };
  const saved = cards.filter(({ stage }) => stage === 'saved').length;
  if (saved > 0) return { counted: 'saved', count: saved };
  if (queued > 0) return { counted: 'queued', count: queued };
  return { counted: 'withdrawn', count: cards.length };
}

/**
 * What the line says where an application is at Offer (DESIGN 7, "An offer leads the Applications
 * head").
 */
export interface OfferWords {
  /** How many are at Offer. */
  count: number;
  /**
   * The line after "an offer" or "2 offers", its stop and all: " from Northwind Freight.", " for
   * Deck Officer." where one has no company, ", from Northwind Freight and Harbour Ferries."; the
   * stop alone past two, where two don't both have a company, or where two names wouldn't fit the
   * head's two lines. A name that ends in its own mark ("Acme Co.") takes no stop after it.
   */
  rest: string;
  /** How many more are in play, not at Offer, for the sentence. */
  more: number;
}

/** The most two companies' names may run together, so the line stays about two lines long. */
const TWO_NAMES_MOST = 36;

/** The line's words where an application is at Offer, the first to get there first; else none. */
export function offerWords(
  cards: readonly Pick<Card, 'stage' | 'title' | 'company' | 'came'>[],
): OfferWords | undefined {
  const offers = cards
    .filter(({ stage }) => stage === 'offer')
    .toSorted((one, other) => one.came - other.came);
  const [first, second] = offers;
  if (first === undefined) return undefined;
  const more = cards.filter(({ stage }) => OPEN.has(stage)).length - offers.length;
  const count = offers.length;
  const said = (whose: string) => ({
    count,
    rest: `${whose}${/[.…?!]$/u.test(whose) ? '' : '.'}`,
    more,
  });
  if (count === 1) {
    return said(first.company === undefined ? ` for ${first.title}` : ` from ${first.company}`);
  }
  const [one, other] = [first.company, second?.company];
  if (count > 2 || one === undefined || other === undefined) return said('');
  if (one === other) return said(` from ${one}`);
  if (one.length + other.length > TWO_NAMES_MOST) return said('');
  return said(`, from ${one} and ${other}`);
}

/** The sentence where an application is at Offer: what else is in play, then the next step. */
export function offerSentence(
  cards: readonly Card[],
  now: number,
  more: number,
  locale = writtenIn(),
): string | undefined {
  const said = [
    more === 0 ? undefined : `${more.toLocaleString(locale)} more in play.`,
    stepSentence(cards, now, locale),
  ].filter((part) => part !== undefined);
  return said.length === 0 ? undefined : said.join(' ');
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
 * The week after the search's total ("14 sent so far, 2 this week"; DESIGN 7, "The week with the
 * search's total"), as the words before its count and after it: "none yet this week", "2 of 10
 * this week", "10 of 10 this week, goal met"; and where every one went this week, that they did.
 */
export function weekAfterTotal(
  total: number,
  sent: number,
  goal: number | null,
  locale = writtenIn(),
): WeekParts | string {
  if (goal !== null) {
    const met = sent >= goal ? ', goal met' : '';
    return { before: '', sent, after: ` of ${goal.toLocaleString(locale)} this week${met}` };
  }
  if (sent === 0) return 'none yet this week';
  if (sent === total) return total === 1 ? 'this week' : 'all this week';
  return { before: '', sent, after: ' this week' };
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
  locale = writtenIn(),
): string {
  return stepSentence(cards, now, locale) ?? COUNTED_SENTENCE[counted];
}

/** The soonest next step with a day, as its row says the day; none where no step has one. */
function stepSentence(cards: readonly Card[], now: number, locale: string): string | undefined {
  const [soonest] = dueAcross(cards);
  const day = soonest === undefined ? undefined : dueOf(soonest.step, now, locale);
  if (soonest === undefined || day === undefined) return undefined;
  const words = stepWords(soonest.step.words);
  // A step that ends in its own mark, or cut with "…", takes no stop after it.
  return `Next: ${words}${/[…?!]$/u.test(words) ? '' : '.'} ${day.words}.`;
}
