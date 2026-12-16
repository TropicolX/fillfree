import type { KeptInterview } from '../../calendars/kept-interviews';
import type { Job } from '../../jobs/job';
import {
  applicationName,
  type ApplicationRecord,
  STAGES,
  type Stage,
  type Step,
} from '../../tracker/record';
import { shortDay } from '../short-day';
import { dayOf } from './next-steps';

/*
 * The tracker's board (SPEC 4.11): SPEC's seven stages, each a column of the applications that
 * stand there, the last to come first, each card by its job and the day it was sent, else saved,
 * or its next interview's (DESIGN 7, "Interviews").
 */

/** Each stage as its column is headed. */
export const STAGE_NAMES: Record<Stage, string> = {
  saved: 'Saved',
  applied: 'Applied',
  screening: 'Screening',
  interviewing: 'Interviewing',
  offer: 'Offer',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
};

/** An application on the board. */
export interface Card {
  id: string;
  stage: Stage;
  /** The job's title, where fillfree knows the job, else the application as fillfree names it. */
  title: string;
  /** The company it's for, where that's known. */
  company?: string;
  /**
   * The day it was sent, or the day they gave for it (a move to a stage that says it went gives
   * one), where there's one; else the day it came in, and whether it was imported.
   */
  day: { sent: boolean; at: number; imported?: true };
  /** When it came to the stage it's at. */
  came: number;
  /** Its next steps not done that have a day they're due by, as it keeps them. */
  due: readonly DueBy[];
  /** When the interviews on it are, found in their calendars, where the board reads them. */
  interviews?: readonly When[];
}

/** When an interview is. */
export type When = Pick<KeptInterview, 'start' | 'end'>;

/**
 * How far ahead a day coming up is said without its year: the line names only interviews not over
 * yet, so "Interview 5 Jan" said in December can only be next month's.
 */
const NO_YEAR_AHEAD = 183 * 24 * 60 * 60 * 1000;

/** A next step with the day it's due by. */
export type DueBy = Step & { due: string };

const isDue = (step: Step): step is DueBy => step.doneAt === undefined && step.due !== undefined;

export interface Column {
  stage: Stage;
  cards: readonly Card[];
}

/**
 * When an application came to the stage it's at: its last move, where that was to it; else, past
 * Saved, the day it was sent; else when it was first kept.
 */
export function cameAt({
  stage,
  moves,
  sentAt,
  createdAt,
}: Pick<ApplicationRecord, 'stage' | 'moves' | 'sentAt' | 'createdAt'>): number {
  const last = moves.at(-1);
  if (last?.to === stage) return last.at;
  if (stage !== 'saved' && sentAt !== undefined) return sentAt;
  return createdAt;
}

/**
 * An application as its card shows it, by the job it's for where the feed has the job, with the
 * interviews on it where they're given.
 */
export function cardOf(
  record: ApplicationRecord,
  job?: Pick<Job, 'title' | 'company'>,
  interviews?: readonly When[],
): Card {
  const company = (job?.company ?? record.company ?? '').trim();
  return {
    id: record.id,
    stage: record.stage,
    title: job === undefined ? applicationName(record) : job.title,
    ...(company === '' ? {} : { company }),
    day:
      record.sentAt === undefined
        ? { sent: false, at: record.createdAt, ...(record.imported && { imported: true as const }) }
        : { sent: true, at: record.sentAt },
    came: cameAt(record),
    due: record.steps.filter(isDue),
    ...(interviews !== undefined && {
      interviews: interviews.map(({ start, end }) => ({ start, end })),
    }),
  };
}

/** The seven columns in SPEC's order, each with the last to come to it first. */
export function columnsOf(cards: readonly Card[]): Column[] {
  return STAGES.map((stage) => ({
    stage,
    cards: cards.filter((card) => card.stage === stage).sort((one, other) => other.came - one.came),
  }));
}

/**
 * "Interview 18 Dec", the day of the soonest interview on it not over yet, with the year only
 * where it's half a year off or more. Else by its stage, so it never names one it has left or not
 * reached: at Saved, "Saved 1 Dec", the day it came there; past it, "Applied 3 Dec", the day it
 * was sent or given; else "Imported 13 Dec" or "Added 11 Dec", the day it came in (added past
 * Saved with no day, or withdrawn unsent). With the year where it isn't this one.
 */
export function dayWords(
  { stage, came, day, interviews = [] }: Pick<Card, 'stage' | 'came' | 'day' | 'interviews'>,
  now: number,
  locale?: string,
): string {
  const next = Math.min(...interviews.flatMap(({ start, end }) => (end > now ? [start] : [])));
  // `shortDay` leaves the year out where the day is in the year of the `now` it's given.
  if (next !== Infinity)
    return `Interview ${shortDay(next, next - now < NO_YEAR_AHEAD ? next : now, locale)}`;
  if (stage === 'saved' && day.imported !== true) return `Saved ${shortDay(came, now, locale)}`;
  if (stage !== 'saved' && day.sent) return `Applied ${shortDay(day.at, now, locale)}`;
  return `${day.imported === true ? 'Imported' : 'Added'} ${shortDay(day.at, now, locale)}`;
}

/**
 * What a card says of its steps (DESIGN 7, "The Applications head", step (c)): "Step overdue"
 * where one's day has passed, else "Step due today" where one's due today; nothing for later ones.
 */
export function stepNote({ due }: Pick<Card, 'due'>, now: number): string | undefined {
  const today = dayOf(now);
  if (due.some((step) => step.due < today)) return 'Step overdue';
  if (due.some((step) => step.due === today)) return 'Step due today';
  return undefined;
}
