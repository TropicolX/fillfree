import { postingAt } from '../../boards/posting';
import type { KeptInterview } from '../../calendars/kept-interviews';
import { employerKey, type LogoOf, logoOfJob } from '../../job-board/logo-packs';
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
import { staysOf } from './stays';

/*
 * The tracker's board (SPEC 4.11): SPEC's seven stages, each a column of the applications that
 * stand there, the last to come first, each card by its job, its next interview where one's coming
 * (DESIGN 7, "Interviews") and the day it came to its column.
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

/** The stages an application ends at, off the road from Saved to Offer. */
export const ENDS: readonly Stage[] = ['rejected', 'withdrawn'];

/** The road: every other stage, in order, a column of the board each. */
export const ROAD: readonly Stage[] = STAGES.filter((stage) => !ENDS.includes(stage));

/** The stages where the next word is the employer's: Saved waits on the person, as an offer does. */
const THEIR_WORD: readonly Stage[] = ['applied', 'screening', 'interviewing'];

/** How many days with nothing heard before an application has gone quiet: two weeks. */
const QUIET_AFTER = 14;

/** An application on the board. */
export interface Card {
  id: string;
  stage: Stage;
  /** The feed's job it's for, where it was kept from one. */
  jobId?: string;
  /** The job's title, where fillfree knows the job, else the application as fillfree names it. */
  title: string;
  /** The company it's for, where that's known. */
  company?: string;
  /** Its employer's names where the job is listed, to find its logo by (`LogoOf`). */
  employers?: LogoOf['employers'];
  /**
   * The day it was sent, or the day they gave for it (a move to a stage that says it went gives
   * one), where there's one; else the day it came in.
   */
  day: { sent: boolean; at: number };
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
 * When an application came to the stage it's at: the move that brought it there, which one put
 * back the same day isn't; else, past Saved, the day it was sent; else when it was first kept.
 */
export function cameAt(
  record: Pick<
    ApplicationRecord,
    'stage' | 'moves' | 'sentAt' | 'createdAt' | 'byHand' | 'imported'
  >,
): number {
  const { stage, sentAt, createdAt } = record;
  const last = staysOf(record).at(-1);
  if (last?.stage === stage && last.at !== undefined) return last.at;
  if (stage !== 'saved' && sentAt !== undefined) return sentAt;
  return createdAt;
}

/** The employer whose job is at an address: by its name on its board, or by its own site. */
function employerAt(address: string): string[] {
  const posting = postingAt(address);
  if (posting === undefined) return [employerKey('careers', new URL(address).hostname)];
  const { board, company } = posting;
  return company === undefined ? [] : [employerKey(board, company)];
}

/**
 * An application as its card shows it, by the job it's for where the feed has the job, with the
 * interviews on it where they're given.
 */
export function cardOf(
  record: ApplicationRecord,
  job?: Pick<Job, 'title' | 'company'> & Partial<Pick<Job, 'listed'>>,
  interviews?: readonly When[],
): Card {
  const company = (job?.company ?? record.company ?? '').trim();
  return {
    id: record.id,
    stage: record.stage,
    ...(record.jobId === undefined ? {} : { jobId: record.jobId }),
    title: job === undefined ? applicationName(record) : job.title,
    ...(company === '' ? {} : { company }),
    employers: [
      ...(logoOfJob({ company, listed: job?.listed ?? [] }).employers ?? []),
      ...(record.address === undefined ? [] : employerAt(record.address)),
    ],
    day:
      record.sentAt === undefined
        ? { sent: false, at: record.createdAt }
        : { sent: true, at: record.sentAt },
    came: cameAt(record),
    due: record.steps.filter(isDue),
    ...(interviews !== undefined && {
      interviews: interviews.map(({ start, end }) => ({ start, end })),
    }),
  };
}

/**
 * Each feed job's application that has gone, by the job's ID: past Saved, so it's been sent, and
 * where two are for one job, the one that came to its stage last. A job only saved isn't here: it's
 * still to apply to.
 */
export function sentByJob(cards: readonly Card[]): ReadonlyMap<string, Card> {
  const sent = new Map<string, Card>();
  for (const card of cards) {
    if (card.jobId === undefined || card.stage === 'saved') continue;
    const other = sent.get(card.jobId);
    if (other === undefined || card.came > other.came) sent.set(card.jobId, card);
  }
  return sent;
}

/** The seven columns in SPEC's order, each with the last to come to it first. */
export function columnsOf(cards: readonly Card[]): Column[] {
  return STAGES.map((stage) => ({
    stage,
    cards: cards.filter((card) => card.stage === stage).sort((one, other) => other.came - one.came),
  }));
}

/**
 * "Interview on 18 Dec", the day of the soonest interview on it not over yet, with the year only
 * where it's half a year off or more; nothing where there's none coming.
 */
export function interviewWords(
  { interviews = [] }: Pick<Card, 'interviews'>,
  now: number,
  locale?: string,
): string | undefined {
  const next = Math.min(...interviews.flatMap(({ start, end }) => (end > now ? [start] : [])));
  if (next === Infinity) return undefined;
  // `shortDay` leaves the year out where the day is in the year of the `now` it's given.
  return `Interview on ${shortDay(next, next - now < NO_YEAR_AHEAD ? next : now, locale)}`;
}

/**
 * When there was last word of one gone quiet (DESIGN 7, "Gone quiet"); nothing for one that hasn't:
 * the next word is theirs, and there's been none for two weeks or more, by the days its card says.
 * An interview is word of them until it's as long over, so one coming, or one last week, keeps it
 * from quiet.
 */
export function quietSince(
  { stage, came, interviews = [] }: Pick<Card, 'stage' | 'came' | 'interviews'>,
  now: number,
): number | undefined {
  if (!THEIR_WORD.includes(stage)) return undefined;
  const heard = Math.max(came, ...interviews.map(({ end }) => end));
  const since = new Date(now);
  since.setDate(since.getDate() - QUIET_AFTER);
  return dayOf(heard) <= dayOf(since.getTime()) ? heard : undefined;
}

/** Whether it's gone quiet. */
export const isQuiet = (card: Parameters<typeof quietSince>[0], now: number): boolean =>
  quietSince(card, now) !== undefined;

/**
 * Whether its card offers "Move to Interviewing": an interview's coming on it and it's short of
 * Interviewing. fillfree found the interview and asks, as it moves no card itself (DESIGN 7, "A
 * card").
 */
export function offersInterviewing(card: Pick<Card, 'stage' | 'interviews'>, now: number): boolean {
  return (
    STAGES.indexOf(card.stage) < STAGES.indexOf('interviewing') &&
    interviewWords(card, now) !== undefined
  );
}

/**
 * "Since 1 Dec", the day it came to the column it's in, by the one rule in every column, so the
 * line never names a stage the card isn't at. With the year where it isn't this one.
 */
export function sinceWords({ came }: Pick<Card, 'came'>, now: number, locale?: string): string {
  return `Since ${shortDay(came, now, locale)}`;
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
