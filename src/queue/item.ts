import { z } from 'zod';
import { ASSESSMENTS } from '../questions/assessment';

/*
 * One application in the agent's queue (SPEC 4.9's batch applying): the job's
 * application page, where the agent runs, and where it is in the queue. Each keeps its own state
 * in storage, so a queue survives its window hidden, its tabs frozen and the background put to
 * sleep: whatever was running is found and carried on.
 */

const WebAddress = z.url({ protocol: /^https?$/ }).max(2000);
const Moment = z.number().int().nonnegative();

/** Where an application stands in the queue. */
export const QUEUE_STATES = ['waiting', 'running', 'paused', 'ended'] as const;

/** The longest employer's sentence and company name a row keeps where it paused for no AI. */
export const NO_AI_SAID_LONGEST = 500;
export const NO_AI_COMPANY_LONGEST = 200;
/**
 * The most assessments a row counts, and the most its runs remember stopping for: at least as
 * many as a run remembers of one page one by one (`PAGE_MOST`), so it keeps all of the page it
 * stopped on.
 */
export const ASSESSMENTS_MOST = 500;
export const TOLD_MOST = 100;
/** The most answers an application keeps for itself alone. */
export const ANSWERS_MOST = 50;

export const QueueItem = z.object({
  id: z.string().min(1),
  createdAt: Moment,
  updatedAt: Moment,
  /** The job it's for, where it came from the feed. */
  jobId: z.string().min(1).optional(),
  /** The application's own page, where the agent runs. */
  address: WebAddress,
  /** The application's title, as the queue shows it. */
  title: z.string().max(300),
  state: z.enum(QUEUE_STATES).default('waiting'),
  /**
   * The tab it runs in, and the queue's window it's in, while it's running or paused. Both are
   * good for one browser session only, and a tab's ID is used again after: before the runner
   * drives or closes it, it checks it's still that tab in that window, and sends the application
   * back to waiting where it isn't (`requeue`). An imported row's never is.
   */
  tabId: z.number().int().nonnegative().optional(),
  windowId: z.number().int().nonnegative().optional(),
  /** When it started running, for the queue to tell how long it's taken. */
  startedAt: Moment.optional(),
  /**
   * What its runs learned, kept as they learn it, so a run carried on after the background slept
   * goes by it too: that a page held an answer the person hasn't approved, which auto-submit
   * never sends (`newWords`); and when a submit was pressed (`pressedAt`), after which the queue
   * never runs it again, as a submit is never pressed twice (SPEC 3).
   */
  newWords: z.boolean().optional(),
  pressedAt: Moment.optional(),
  /**
   * Where the person's AI kept saying "too many requests": not run again before `notBefore`,
   * in its tab, and how many times in a row (`limited`), as each wait is longer. A rate limit
   * slows the queue and never ends an application (SPEC 4.9).
   */
  notBefore: Moment.optional(),
  limited: z.number().int().positive().optional(),
  /**
   * How it ended, or why it's paused, by the agent's word for it: `sent`, `stopped`, `asked`,
   * or a pause's (`ready-to-submit`, `bot-check`…). Nothing while it waits or runs.
   */
  why: z.string().min(1).max(60).optional(),
  /**
   * The code of the error it stopped on, where it stopped on one, as the side panel showed it
   * (DESIGN 7), for the queue's page to show under why. Gone once it moves on.
   */
  code: z
    .string()
    .regex(/^E[1-6]\d{2}$/u)
    .optional(),
  /**
   * Where the agent paused for questions only the person can answer, for the queue's page to show:
   * the first, as the form words it, or its AI's words where it named no field on the page
   * (`byAi`); and how many there are, where more than one. Where it's ready to submit, the ones
   * they were asked and left empty. Gone once the application moves on.
   */
  question: z.string().min(1).max(500).optional(),
  questions: z.number().int().min(2).optional(),
  byAi: z.literal(true).optional(),
  /**
   * The page the agent was going to, where it paused at a site fillfree may not use yet (SPEC
   * 2.7), for the person to allow. Where it's left out, the site is the application's own.
   */
  site: WebAddress.optional(),
  /**
   * Where it paused for an employer that asks for no AI before asking the person's AI anything
   * (SPEC 2.4): the employer's sentence and its company where known, for the queue's page to say.
   * Kept where they choose to write their own answers (`own-answers`), as the page says it still.
   */
  noAi: z
    .object({
      said: z.string().min(1).max(NO_AI_SAID_LONGEST),
      company: z.string().min(1).max(NO_AI_COMPANY_LONGEST).optional(),
    })
    .optional(),
  /**
   * Where it paused for assessments on its page, the person's to do (SPEC 2.4): each one's kind,
   * in the page's order, for the queue's page to name. Gone once it moves on.
   */
  assessments: z.array(z.enum(ASSESSMENTS)).min(1).max(ASSESSMENTS_MOST).optional(),
  /**
   * The assessments its runs stopped for, done or left, as a run remembers them (its kind and
   * words, or a page of many by its address, at most 210 characters), the latest last: a run
   * carried on goes on past them, as the side panel's does (DESIGN 6, "An assessment"). Kept as
   * it moves on, till its form is opened anew.
   */
  toldOf: z.array(z.string().min(1).max(500)).max(TOLD_MOST).optional(),
  /**
   * The questions its runs stopped for, as a run remembers them (`Remembered.askedOf`), the latest
   * last: a run carried on never asks them again. Kept as it moves on, till its form is opened
   * anew.
   */
  askedOf: z.array(z.string().min(1).max(500)).max(TOLD_MOST).optional(),
  /** Those of them they left empty, as each step was last read (`Remembered.leftOf`). */
  leftOf: z.array(z.string().min(1).max(500)).max(TOLD_MOST).optional(),
  /** What was theirs and open on a page as it was last read (`Remembered.unreadOf`). */
  unreadOf: z.array(z.string().min(1).max(500)).max(TOLD_MOST).optional(),
  /** The first answered page's questions (`Remembered.begunOf`), till its form is opened anew. */
  begunOf: z.array(z.string().min(1).max(500)).max(TOLD_MOST).optional(),
  /**
   * That a run stopped for the application's one capture card, a story or a few taps (SPEC 4.14):
   * a run carried on asks it no other, as the side panel keeps one an application.
   */
  captureAsked: z.literal(true).optional(),
  /**
   * That the person chose to use their AI for this application, where its employer asks for no
   * AI: its runs go on with it, though the company's name isn't known to keep the choice by.
   */
  aiAllowed: z.literal(true).optional(),
  /**
   * Answers the person gave for this application alone before the queue started, under the
   * question as its form words it, as the bank keeps an answer from a form: a why, which answers
   * no other job. Its runs fill them before any kept from other forms (`withOwn`).
   */
  answers: z
    .array(
      z.object({
        question: z.string().trim().min(1).max(1000),
        words: z.string().trim().min(1).max(10_000),
      }),
    )
    .max(ANSWERS_MOST)
    .optional(),
  /**
   * The story each question its runs wrote from one was written from, by the question as its form
   * words it: so no story is told twice in the application, on a page a run carried on comes to
   * as on the first (`runDrafts`).
   */
  storiesUsed: z
    .array(
      z.object({
        question: z.string().trim().min(1).max(1000),
        entryId: z.string().min(1).max(200),
      }),
    )
    .max(ANSWERS_MOST)
    .optional(),
  /**
   * The bank entry each draft or kept answer its runs put on a page came from, any shelf's, by the
   * question as its form words it: each entry names the application once its record is kept
   * (SPEC 4.14, "which applications used it"), as a run's end and its record can come after the
   * background slept.
   */
  entriesUsed: z
    .array(
      z.object({
        question: z.string().trim().min(1).max(1000),
        entryId: z.string().min(1).max(200),
      }),
    )
    .max(ANSWERS_MOST)
    .optional(),
});
export type QueueItem = z.infer<typeof QueueItem>;
export type QueueInput = Omit<z.input<typeof QueueItem>, 'id' | 'createdAt' | 'updatedAt'>;

/**
 * Whether fillfree hasn't started on an application yet: no form was opened for it, so there's
 * nothing to lose in taking it out. One sent back to wait has been started on.
 */
export const unstarted = ({ state, startedAt }: Pick<QueueItem, 'state' | 'startedAt'>) =>
  state === 'waiting' && startedAt === undefined;
