import type { KeptInterviews } from '../../calendars/kept-interviews';
import type { JobsRepository } from '../../jobs/jobs-repository';
import { logger } from '../../lib/logger';
import { DOT } from '../../lib/text';
import type { SettingsRepository } from '../../storage/settings';
import type { RecordsRepository } from '../../tracker/records-repository';
import type { Card } from '../applications/board';
import { readCards } from '../applications/board-view';
import { applicationWords, dueAcross } from '../applications/due-steps';
import {
  COUNTED_WORDS,
  countedOf,
  offerWords,
  weekWords,
  type OfferWords,
} from '../applications/head-words';
import { soonWords, timeWords } from '../applications/interview-words';
import { dueOf } from '../applications/next-steps';
import { writtenIn } from '../../lib/written-in';

/** A step's day as the dashboard says and marks it (`dueOf`). */
type Day = NonNullable<ReturnType<typeof dueOf>>;
import { sentInWeek } from '../applications/weekly-goal';
import { live, type Live } from '../live';

/*
 * The person's search at a glance, for the side panel's quiet pages (DESIGN 7, "The panel's quiet
 * pages show the search"): what's in play and the week against the goal, in the Applications
 * head's own words, then the next interview and the soonest step due. All of it from what fillfree
 * keeps, nothing from the page.
 */

/** What the panel shows of the search. */
export interface Glance {
  /** What's in play and the week: "2 in play · 2 of 10 sent this week". */
  line: string;
  /** What it counts, as the Applications head's line says it: 2, "in play". */
  counted: { count: number; words: string };
  /** What leads in its place where an application is at Offer, as it leads that head. */
  offers?: OfferWords;
  /** How many were sent this week. */
  sent: number;
  /** The week against the goal, where there's one, for its bar. */
  week?: { sent: number; goal: number };
  /** The next interview on an application: what it's for, and when, as Interviews says it. */
  interview?: { id: string; what: string; when: string };
  /** The soonest step due: its words, the application it's for, and its day as the dashboard's. */
  step?: { id: string; words: string; application: string; day: Day };
}

/** The applications kept, and the weekly goal, as the glance is worked out from them. */
export interface Search {
  cards: readonly Card[];
  goal: number | null;
}

/**
 * The search at `now`, in weeks starting on `firstDay`; nothing with no application, as a first
 * run has no search to show.
 */
export function glanceOf(
  { cards, goal }: Search,
  now: number,
  firstDay: number,
  locale = writtenIn(),
): Glance | undefined {
  if (cards.length === 0) return undefined;
  const { counted, count } = countedOf(cards);
  const sent = sentInWeek(cards, now, firstDay);
  const week = weekWords(sent, goal, locale);
  const counts = `${count.toLocaleString(locale)} ${COUNTED_WORDS[counted]}`;
  const line = week === undefined ? counts : `${counts}${DOT}${week}`;
  const offers = offerWords(cards);
  const interview = nextInterview(cards, now, locale);
  const step = soonestStep(cards, now, locale);
  return {
    line,
    counted: { count, words: COUNTED_WORDS[counted] },
    ...(offers === undefined ? {} : { offers }),
    sent,
    ...(goal === null ? {} : { week: { sent, goal } }),
    ...(interview === undefined ? {} : { interview }),
    ...(step === undefined ? {} : { step }),
  };
}

/** The soonest interview on an application not yet over, as Interviews' head says it. */
function nextInterview(cards: readonly Card[], now: number, locale = writtenIn()) {
  const [next] = cards
    .flatMap((card) => (card.interviews ?? []).map((interview) => ({ card, ...interview })))
    // One with no end of its own is over once it starts.
    .filter(({ start, end }) => Math.max(start, end) > now)
    .sort((one, other) => one.start - other.start);
  if (next === undefined) return undefined;
  const { card, start, end } = next;
  const soon = soonWords(start, now);
  const company = card.company?.trim() ?? '';
  return {
    id: card.id,
    what: company === '' ? card.title : `${card.title} at ${company}`,
    when: `${soon === undefined ? '' : `${soon}${DOT}`}${timeWords(start, end, now, locale)}`,
  };
}

/** The soonest step due across the applications, as the Applications head says its day. */
function soonestStep(cards: readonly Card[], now: number, locale = writtenIn()) {
  const [soonest] = dueAcross(cards);
  const day = soonest === undefined ? undefined : dueOf(soonest.step, now, locale);
  if (soonest === undefined || day === undefined) return undefined;
  return {
    id: soonest.application.id,
    words: soonest.step.words.trim(),
    application: applicationWords(soonest.application),
    day,
  };
}

/**
 * The applications kept, with the interviews on them, and the weekly goal. Where the goal can't be
 * read, the week is counted without one, as the Applications head does.
 */
export async function readSearch(
  records: Pick<RecordsRepository, 'list'>,
  jobs: Pick<JobsRepository, 'get'>,
  kept: Pick<KeptInterviews, 'all'>,
  settings: Pick<SettingsRepository, 'get'>,
): Promise<Search> {
  const [cards, goal] = await Promise.all([
    readCards(records, jobs, kept),
    settings.get('weeklyGoal').catch((error: unknown) => {
      logger.warn('Side panel: the weekly goal couldn’t be read', error);
      return null;
    }),
  ]);
  return { cards, goal };
}

/**
 * The search, kept read as it changes, so a send in another tab counts at once: nothing until
 * it's first read, "unread" while it can't be before then, read again a moment after a failure.
 */
export function searchView(
  records: Pick<RecordsRepository, 'list'>,
  jobs: Pick<JobsRepository, 'get'>,
  kept: Pick<KeptInterviews, 'all'>,
  settings: Pick<SettingsRepository, 'get'>,
  { retry }: { retry?: number } = {},
): Live<Search | 'unread' | undefined> {
  let failing = false;
  return live<Search | 'unread' | undefined>(
    async () => {
      try {
        const search = await readSearch(records, jobs, kept, settings);
        failing = false;
        return search;
      } catch (error) {
        if (!failing) logger.error('Side panel: the applications couldn’t be read', error);
        failing = true;
        throw error;
      }
    },
    undefined,
    { failed: { value: 'unread' }, ...(retry === undefined ? {} : { retry }) },
  );
}
