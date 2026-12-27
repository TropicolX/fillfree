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

/** Whether they've made something of a job: an application, a resume, a letter or a story for it. */
async function isUsed(db: AppDb, id: string): Promise<boolean> {
  const isFor = ({ jobId }: { jobId?: string | null | undefined }) => jobId === id;
  const made = await Promise.all([
    db.records.filter(isFor).count(),
    db.queue.filter(isFor).count(),
    db.tailorings.filter(isFor).count(),
    db.letters.filter(isFor).count(),
    db.bank.filter((entry) => entry.shelf === 'why' && isFor(entry)).count(),
  ]);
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
    const posting = await db.postings.get(job.id);
    const isTheirs = posting?.from === from;
    const age = now() - (posting?.readAt ?? 0);
    if (isTheirs && age < AGAIN_AFTER) return;
    const used = await isUsed(db, job.id);
    if (isTheirs) {
      const came = used ? await readAgain(job, from.slice(OURS.length)) : 'unread';
      if (came === 'read' || (came === 'unread' && age < KEPT_FOR)) return;
    }
    await db.transaction('rw', db.jobs, db.postings, db.reads, db.startupJobs, async () => {
      if (isTheirs) {
        await db.postings.delete(job.id);
        // What their AI made of it has its words.
        await db.reads.filter(({ jobId }) => jobId === job.id).delete();
      }
      // One that's still listed there, and was never read, is as fresh as the list.
      const isListed =
        !isTheirs && (await db.startupJobs.get(from.slice(OURS.length))) !== undefined;
      const isTheirsAlone = job.source === STARTUP_JOBS && job.alsoOn.length === 0;
      if (!used && isTheirsAlone && !isListed) await db.jobs.delete(job.id);
    });
  }

  return async () => {
    for (const job of await db.jobs.where('listed').startsWith(OURS).toArray()) {
      const from = job.listed.find((one) => one.startsWith(OURS));
      if (from !== undefined) await goOver(job, from);
    }
  };
}
