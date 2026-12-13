import type { Job } from '../../jobs/job';
import {
  applicationName,
  type ApplicationRecord,
  STAGES,
  type Stage,
  type Step,
} from '../../tracker/record';
import { shortDay } from '../short-day';

/*
 * The tracker's board (SPEC 4.11): SPEC's seven stages, each a column of the applications that
 * stand there, the last to come first, each card by its job and the day it was sent, else saved.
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
  /** The day it was sent, where it was; else the day it was saved, or imported. */
  day: { sent: boolean; at: number; imported?: true };
  /** When it came to the stage it's at. */
  came: number;
  /** Its next steps not done that have a day they're due by, as it keeps them. */
  due: readonly DueBy[];
}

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

/** An application as its card shows it, by the job it's for where the feed has the job. */
export function cardOf(record: ApplicationRecord, job?: Pick<Job, 'title' | 'company'>): Card {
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
 * "Applied 3 Dec", or "Saved 1 Dec" for one not sent, "Imported 13 Dec" for one imported with no
 * day it was sent, with the year where it isn't this one.
 */
export function dayWords({ day }: Pick<Card, 'day'>, now: number, locale?: string): string {
  const words = day.sent ? 'Applied' : day.imported ? 'Imported' : 'Saved';
  return `${words} ${shortDay(day.at, now, locale)}`;
}
