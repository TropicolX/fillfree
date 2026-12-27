import type { Markup, PostingPart } from '../boards/description';
import { askStartupJob } from '../boards/startup-jobs';
import type { Job } from '../jobs/job';
import { postingKeeper } from '../jobs/postings';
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

  /** Whether a posting has been read again, isn't there any more, or couldn't be asked for. */
  async function readAgain(job: Job, sourceId: string): Promise<'read' | 'gone' | 'unread'> {
    const withKey = await key();
    if (withKey === undefined) return 'unread';
    const { status, posting } = await askStartupJob(sourceId, withKey, send);
    await wait(APART);
    if (posting === undefined) return status === 404 ? 'gone' : 'unread';
    const listing = { source: STARTUP_JOBS, sourceId };
    await keep(job, listing, { readAt: now(), fetch: () => Promise.resolve(posting) });
    return 'read';
  }

  async function goOver(job: Job, from: string): Promise<void> {
    const sourceId = from.slice(OURS.length);
    const theirs = async () => {
      const posting = await db.postings.get(job.id);
      return posting?.from === from ? posting : undefined;
    };
    const posting = await theirs();
    if (posting !== undefined) {
      const age = now() - (posting.readAt ?? 0);
      if (age < AGAIN_AFTER) return;
      const came = (await isUsed(db, job.id)) ? await readAgain(job, sourceId) : 'unread';
      if (came === 'read' || (came === 'unread' && age < KEPT_FOR)) return;
    }
    const tables = [db.jobs, db.postings, db.reads, db.startupJobs, ...MADE_IN];
    await db.transaction('rw', tables, async () => {
      // They may have opened it again, or made something of it, while it was asked for.
      if ((await theirs())?.readAt !== posting?.readAt) return;
      if (posting !== undefined) {
        await db.postings.delete(job.id);
        // What their AI made of it has its words.
        await db.reads.filter(({ jobId }) => jobId === job.id).delete();
      } else if ((await db.startupJobs.get(sourceId)) !== undefined) {
        // Its posting never came, and what's kept of it is as fresh as the list it's on.
        return;
      }
      if (job.alsoOn.length === 0 && !(await isUsed(db, job.id))) await db.jobs.delete(job.id);
    });
  }

  return async () => {
    for (const job of await db.jobs.where('listed').startsWith(OURS).toArray()) {
      const from = job.listed.find((one) => one.startsWith(OURS));
      if (from !== undefined) await goOver(job, from);
    }
  };
}
