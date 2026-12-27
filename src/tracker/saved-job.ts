import { listedKey, LONGEST_WORDS, SAVED_FROM_PAGE, type Listing } from '../jobs/job';
import { JobsRepository } from '../jobs/jobs-repository';
import { KeptPosting } from '../jobs/postings';
import type { JobOnPage } from '../page/posting/job';
import { linkedInJobAddress } from '../page/posting/linkedin-job';
import type { AppDb } from '../storage/db';
import { deleteApplication } from './delete-application';
import type { ApplicationRecord } from './record';
import { pageOf, RecordsRepository } from './records-repository';

/*
 * A job saved from the page it was on (SPEC 4.11): kept as the feed keeps a job, with the page as
 * its source, and its description as the feed keeps a posting, so its detail on the Jobs page
 * reads as any other; and an application at Saved, linked to it, at the job's address. One
 * address is one application, so a job saved again is the same one.
 */

/** The longest address a saved page is named by. A longer one is named by its hash. */
const LONGEST_NAME = 300;

/** Words cut to what's kept, at a space where there's one near the end. */
function cut(words: string): string {
  if (words.length <= LONGEST_WORDS) return words;
  const room = words.slice(0, LONGEST_WORDS - 1);
  const space = room.lastIndexOf(' ');
  return `${space > LONGEST_WORDS / 2 ? room.slice(0, space) : room}…`;
}

/** SHA-256, in hex. */
async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** What a save made, for "Undo" to take off: its application, always, and maybe its job. */
export interface Made {
  /** Its job, where fillfree had none for it: left out, one it had already stays. */
  jobId?: string;
}

/**
 * Keeps a job saved from a page and the application for it at Saved, and gives the application,
 * with what this save made where the application is new.
 * A job already kept from that address gets what was read now; an application already kept there
 * keeps where it stands, its own title and what it went with, and is linked to the job.
 */
export async function saveJob(
  db: AppDb,
  { job, address }: { job: JobOnPage; address: string },
): Promise<{ application: ApplicationRecord; made?: Made }> {
  const page = pageOf(address);
  const sourceId = page.length <= LONGEST_NAME ? page : `sha256:${await sha256(page)}`;
  const listing: Listing = {
    source: SAVED_FROM_PAGE,
    sourceId,
    title: cut(job.title),
    company: cut(job.company),
    place: cut(job.place),
    listing: page,
    ...job.facts,
  };
  const stamp = await sha256(JSON.stringify(job.parts));
  const from = listedKey(listing);
  const jobs = new JobsRepository(db);
  const records = new RecordsRepository(db);
  return db.transaction('rw', db.jobs, db.postings, db.records, async () => {
    const had = await db.jobs.count();
    const kept = await jobs.keep(listing);
    const isNew = (await db.jobs.count()) > had;
    // Its own listing's posting, or the one from the page where the job has none: another
    // source's stays, as the feed keeps it.
    const posted = await db.postings.get(kept.id);
    const posting = KeptPosting.safeParse({ jobId: kept.id, from, stamp, parts: job.parts });
    if (posted === undefined || posted.parts.length === 0 || posted.from === from) {
      await db.postings.put(
        posting.success ? posting.data : { jobId: kept.id, from, stamp, parts: [] },
      );
    }
    const before = await records.at(page);
    const application = await records.keep({
      address: page,
      // A title its own page gave stays; one it never gave is the job's.
      title: before === undefined || before.title === '' ? listing.title : before.title,
      jobId: kept.id,
      ...(before?.company === undefined && listing.company !== ''
        ? { company: listing.company }
        : {}),
    });
    return {
      application,
      ...(before === undefined ? { made: isNew ? { jobId: kept.id } : {} } : {}),
    };
  });
}

/**
 * Takes off what a save made, as "Undo" on the job just saved does: its application, and the job
 * with its posting where the save put it there and no other application is for it. Whether it did:
 * not where fillfree has started on it in the queue.
 */
export function unsaveJob(db: AppDb, id: string, { jobId }: Made): Promise<boolean> {
  const tables = [db.records, db.queue, db.settings, db.interviews, db.jobs, db.postings];
  return db.transaction('rw', tables, async () => {
    if ((await deleteApplication(db, id)) === 'started') return false;
    if (jobId === undefined) return true;
    if ((await db.records.filter((record) => record.jobId === jobId).count()) > 0) return true;
    await db.jobs.delete(jobId);
    await db.postings.delete(jobId);
    return true;
  });
}

/**
 * The application kept for the job at a tab's address, known from the address alone, nothing
 * read: on LinkedIn, the job open there, by its own page's address, whatever list it's open in.
 */
export function savedFor(db: AppDb, address: string): Promise<ApplicationRecord | undefined> {
  return new RecordsRepository(db).at(linkedInJobAddress(address) ?? address);
}
