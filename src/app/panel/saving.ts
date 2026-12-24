import { NoRouteError, type Task } from '../../ai/run-task';
import { ERRORS, type ErrorEntry } from '../../errors/errors';
import type { Pay } from '../../jobs/facts';
import type { Job } from '../../jobs/job';
import { withPlaceAndPay, type ModelPlaceAndPay } from '../../jobs/place-and-pay';
import { logger } from '../../lib/logger';
import type { JobOnPage } from '../../page/posting/job';
import type { AppDb } from '../../storage/db';
import { MOST_WHY_LINE, type Stage, type Why } from '../../tracker/record';
import { RecordsRepository } from '../../tracker/records-repository';
import { savedFor, saveJob, unsaveJob, type Made } from '../../tracker/saved-job';
import type { FitHere } from './fit-here';

/** A job just saved from the page beside the panel, as the panel shows it. */
export interface SavedJob {
  /** Its application's ID, for its page in the dashboard. */
  id: string;
  title: string;
  /** None as `''`. */
  company: string;
  /** None as `''`. */
  place: string;
  pay?: Pay;
  /** Where its application stands: Saved for a job new to fillfree, else where it stood. */
  stage: Stage;
  /** What the save made, for "Undo": none where its application was there already. */
  made?: Made;
}

/** A job kept already: its application's ID, and the job by name. */
export interface KeptJob {
  id: string;
  /** None as `''`, where no listing of it was kept. */
  title: string;
  /** Where fillfree knew it. */
  company?: string;
  /** Where its application stands. */
  stage: Stage;
}

/** How saving the job open beside the panel ended. */
export type Saved = { is: 'saved'; job: SavedJob } | { is: 'failed'; error: ErrorEntry };

/** Saving the job open beside the panel (SPEC 4.11), and what's kept already. */
export interface Saving {
  /** The application kept for the job at a page's address, known from it alone. */
  keptAt: (page: string) => Promise<KeptJob | undefined>;
  /** The fit of the job an application is for, by its ID, from what's kept of it; or none. */
  fitOf?: (id: string) => Promise<FitHere | undefined>;
  /** What drew them to the job at a page's address, where they said as they saved it. */
  whyAt: (page: string) => Promise<Why | undefined>;
  /**
   * Reads the job open in a tab and keeps it, with its posting and an application at Saved: in
   * the frame named, where the job is in one, else in the tab's own page.
   */
  save: (tabId: number, frame?: string) => Promise<Saved>;
  /**
   * Keeps what drew them to a job just saved on its application, or with none takes it off.
   * Whether it was kept.
   */
  keepWhy: (id: string, why: Why | undefined) => Promise<boolean>;
  /** Takes off what saving a job made, as "Undo" does. Whether it did. */
  unsave?: (job: SavedJob) => Promise<boolean>;
}

/** The job a page shows and its address, as `readPosting` answers. */
export interface Posting {
  job?: JobOnPage;
  address: string;
}

/** What the page's script reads of the job open on it. */
type Read = (tabId: number, frame?: string) => Promise<Posting>;

/** Runs the request for a job's place and pay on their AI (`runOnYourAi`). */
export type AskPlaceAndPay = (task: Task<ModelPlaceAndPay>) => Promise<ModelPlaceAndPay>;

/**
 * The job with the place or pay their AI read where the page gave none (`withPlaceAndPay`); as it
 * was with no AI of theirs, or where theirs failed, which is logged with its cause.
 */
async function filledIn(job: JobOnPage, ask: AskPlaceAndPay, who: string): Promise<JobOnPage> {
  try {
    return await withPlaceAndPay(job, ask);
  } catch (error) {
    if (error instanceof NoRouteError) {
      logger.info(`${who}: no AI of theirs read its place and pay (${error.reason})`);
    } else {
      logger.warn(`${who}: their AI didn’t read its place and pay, kept without them`, error);
    }
    return job;
  }
}

/**
 * The job with the place and pay kept for it already, where the page gave none now: saved again, a
 * job keeps what an earlier save found, as their AI may not answer this time. Where what's kept
 * can't be read, it's as the page gave it, and keeping it says why it fails.
 */
async function withKept(db: AppDb, job: JobOnPage, address: string): Promise<JobOnPage> {
  if (job.place !== '' && job.facts.pay !== undefined) return job;
  let kept: Job | undefined;
  try {
    const jobId = (await savedFor(db, address))?.jobId;
    kept = jobId === undefined ? undefined : await db.jobs.get(jobId);
  } catch {
    return job;
  }
  if (kept === undefined) return job;
  const pay = job.facts.pay ?? kept.pay;
  return {
    ...job,
    place: job.place === '' ? kept.place : job.place,
    facts: { ...job.facts, ...(pay === undefined ? {} : { pay }) },
  };
}

/**
 * Reads a job with `read` and keeps it, with its posting and an application at Saved, and the place
 * and pay their AI read where neither the page nor an earlier save gave them (`ask`). Each way it fails is logged with its
 * cause, under `who` asked, and said with its own words.
 */
export async function saveRead(
  db: AppDb,
  read: () => Promise<Posting>,
  who: string,
  ask?: AskPlaceAndPay,
): Promise<Saved> {
  let posting: Posting;
  try {
    posting = await read();
  } catch (error) {
    logger.warn(`${who}: ${ERRORS.jobUnread.code}, the page didn’t read its job`, error);
    return { is: 'failed', error: ERRORS.jobUnread };
  }
  const { address } = posting;
  if (posting.job === undefined) {
    logger.info(`${who}: ${ERRORS.jobUnfound.code}, nothing on the page read as a job`);
    return { is: 'failed', error: ERRORS.jobUnfound };
  }
  const known = await withKept(db, posting.job, address);
  const job = ask === undefined ? known : await filledIn(known, ask, who);
  try {
    const { application: kept, made } = await saveJob(db, { job, address });
    return {
      is: 'saved',
      job: {
        id: kept.id,
        title: kept.title,
        company: kept.company ?? job.company,
        place: job.place,
        ...(job.facts.pay === undefined ? {} : { pay: job.facts.pay }),
        stage: kept.stage,
        ...(made === undefined ? {} : { made }),
      },
    };
  } catch (error) {
    logger.warn(`${who}: ${ERRORS.jobUnsaved.code}, a job read from its page wasn’t kept`, error);
    return { is: 'failed', error: ERRORS.jobUnsaved };
  }
}

/** Saving into `db`, with `read` asking the page's script and `ask` their AI. */
export function savingIn(db: AppDb, read: Read, ask?: AskPlaceAndPay): Saving {
  return {
    keptAt: async (page) => {
      const kept = await savedFor(db, page);
      if (kept === undefined) return undefined;
      // By the listing kept for it, as the page named the job: an application begun by an answer
      // has only its tab's title ("(2) Second Officer | Brightwater Ports | LinkedIn"), no name.
      const job = kept.jobId === undefined ? undefined : await db.jobs.get(kept.jobId);
      if (job === undefined) return { id: kept.id, title: '', stage: kept.stage };
      return {
        id: kept.id,
        title: job.title,
        stage: kept.stage,
        ...(job.company === '' ? {} : { company: job.company }),
      };
    },
    whyAt: async (page) => (await savedFor(db, page))?.why,
    save: (tabId, frame) => saveRead(db, () => read(tabId, frame), 'Side panel', ask),
    keepWhy: async (id, why) => {
      // A line past what an application holds is cut, never refused.
      const fits = why && { drew: why.drew, line: why.line.trim().slice(0, MOST_WHY_LINE) };
      try {
        const kept = await new RecordsRepository(db).why(id, fits);
        if (!kept) {
          logger.info(
            `Side panel: ${ERRORS.whyUnkept.code}, the application for what drew them was gone`,
          );
        }
        return kept;
      } catch (error) {
        logger.warn(
          `Side panel: ${ERRORS.whyUnkept.code}, what drew them to a job wasn’t kept`,
          error,
        );
        return false;
      }
    },
    unsave: async ({ id, made }) => {
      if (made === undefined) return false;
      try {
        const undone = await unsaveJob(db, id, made);
        if (!undone) {
          logger.info(
            `Side panel: ${ERRORS.saveNotUndone.code}, fillfree has started on the job in the queue`,
          );
        }
        return undone;
      } catch (error) {
        logger.warn(`Side panel: ${ERRORS.saveNotUndone.code}, a save wasn’t undone`, error);
        return false;
      }
    },
  };
}
