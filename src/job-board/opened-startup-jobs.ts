import type { Markup, PostingPart } from '../boards/description';
import { askStartupJob } from '../boards/startup-jobs';
import { postingKeeper } from '../jobs/postings';
import { logger } from '../lib/logger';
import type { AppDb } from '../storage/db';
import { STARTUP_JOBS } from './startup-jobs';

/*
 * What's kept of Startup Jobs' jobs as they're opened: the job, and its posting. Its terms have what
 * its API gave read again or let go within seven days, so a posting from there says when it was read.
 * It's read again for as long as they've made something of the job, and otherwise goes with the job.
 */

const A_DAY = 24 * 60 * 60 * 1000;
/** How old a posting is when it's read again: two days are left for when it can't be. */
const AGAIN_AFTER = 5 * A_DAY;
/** The longest one's kept without being read again. */
const KEPT_FOR = 7 * A_DAY;
/** Its API takes 20 asks a minute. */
const APART = 3200;

/** What each of its jobs is listed by (`listedKey`), before its number there. */
const OURS = `${STARTUP_JOBS}|`;

/** Where what they make of a job is kept: an application, a resume, a letter or a story for it. */
const MADE_IN = ['records', 'queue', 'tailorings', 'letters', 'bank'];

/** Whether they've made something of a job. */
async function isUsed(db: AppDb, id: string): Promise<boolean> {
  const isFor = (made: { jobId?: string | null }) => made.jobId === id;
  const made = await Promise.all(MADE_IN.map((name) => db.table(name).filter(isFor).count()));
  return made.some((count) => count > 0);
}

/**
 * Lets go of a posting's words in what was made of it, but what was made of the one kept now. A
 * tailored resume says which of its lines it answers, and is shown as changed since with or
 * without them; a letter keeps its own words.
 */
const letGoOfWords = (db: AppDb, id: string): Promise<void> =>
  db.transaction('rw', db.postings, db.reads, db.tailorings, db.letters, async () => {
    const stamp = (await db.postings.get(id))?.stamp;
    const isOld = (made: { jobId: string; posting: string }) =>
      made.jobId === id && made.posting !== stamp;
    await db.reads.filter(isOld).delete();
    // No stamp is "gone", so it's still changed since if the same words come back.
    const gone = { posting: 'gone', changes: [], on: [], planted: [] };
    await db.tailorings.filter(isOld).modify(gone);
    await db.letters.filter(isOld).modify({ planted: [] });
  });

/** Gives what goes over the ones kept, and has each read again or let go, as it's time to. */
export function openedStartupJobs({
  db,
  key,
  parts,
  send = fetch,
  now = Date.now,
  wait = (time) => new Promise((resolve) => setTimeout(resolve, time)),
}: {
  db: AppDb;
  /** Their key for its API, where they've given one. */
  key: () => Promise<string | undefined>;
  /** Reads a posting's markup into its parts. */
  parts: (pieces: readonly Markup[]) => Promise<PostingPart[]>;
  send?: typeof fetch;
  now?: () => number;
  wait?: (time: number) => Promise<unknown>;
}): () => Promise<void> {
  const keep = postingKeeper(db, parts);

  type Came = 'read' | 'gone' | 'unread';
  /** Reads a posting again: whether it has been, isn't there any more, or couldn't be. */
  async function readAgain(id: string, sourceId: string): Promise<Came> {
    const withKey = await key();
    if (withKey === undefined) return 'unread';
    const { status, posting } = await askStartupJob(sourceId, withKey, send);
    await wait(APART);
    if (posting === undefined) return status === 404 ? 'gone' : 'unread';
    // As it's kept now: another source may have been joined to it while it was asked for.
    const job = await db.jobs.get(id);
    if (job === undefined) return 'gone';
    const listing = { source: STARTUP_JOBS, sourceId };
    await keep(job, listing, { readAt: now(), fetch: () => Promise.resolve(posting) });
    return 'read';
  }

  async function goOver(id: string, from: string): Promise<void> {
    const sourceId = from.slice(OURS.length);
    const theirs = async () => {
      const posting = await db.postings.get(id);
      return posting?.from === from ? posting : undefined;
    };
    const posting = await theirs();
    if (posting !== undefined) {
      const age = now() - (posting.readAt ?? 0);
      if (age < AGAIN_AFTER) return;
      const again = async (): Promise<Came> =>
        (await isUsed(db, id)) ? readAgain(id, sourceId) : 'unread';
      const came = await again().catch((error: unknown): Came => {
        logger.warn('Startup Jobs: an opened job’s posting couldn’t be read again', error);
        return 'unread';
      });
      if (came === 'read' || (came === 'unread' && age < KEPT_FOR)) return;
    }
    const tables = [db.jobs, db.postings, db.reads, db.startupJobs, ...MADE_IN];
    await db.transaction('rw', tables, async () => {
      // They may have opened it again, or made something of it, while it was asked for.
      if ((await theirs())?.readAt !== posting?.readAt) return;
      if (posting !== undefined) {
        await db.postings.delete(id);
        await letGoOfWords(db, id);
      } else if ((await db.startupJobs.get(sourceId)) !== undefined) {
        // Its posting never came, and what's kept of it is as fresh as the list it's on.
        return;
      }
      const isOnlyTheirs = (await db.jobs.get(id))?.alsoOn.length === 0;
      if (isOnlyTheirs && !(await isUsed(db, id))) await db.jobs.delete(id);
    });
  }

  return async () => {
    for (const { id, listed } of await db.jobs.where('listed').startsWith(OURS).toArray()) {
      const from = listed.find((one) => one.startsWith(OURS));
      if (from === undefined) continue;
      try {
        await goOver(id, from);
        // Its posting may have been replaced since the last time too: by the employer's own, or as
        // they opened it again.
        await letGoOfWords(db, id);
      } catch (error) {
        logger.warn('Startup Jobs: an opened job couldn’t be gone over', error);
      }
    }
  };
}
