import { listedKey, LONGEST_WORDS, SAVED_FROM_PAGE, type Listing } from '../jobs/job';
import { JobsRepository } from '../jobs/jobs-repository';
import { KeptPosting } from '../jobs/postings';
import type { JobOnPage } from '../page/posting/job';
import { linkedInJobAddress } from '../page/posting/linkedin-job';
import type { AppDb } from '../storage/db';
import type { ApplicationRecord } from './record';
import { pageOf, RecordsRepository } from './records-repository';

/*
 * A job saved from the page it was on (SPEC 4.11): kept as the feed keeps a job, with the page as
 * its source, and its description as the feed keeps a posting, so its detail on the Jobs page
 * reads as any other; and an application at Saved, linked to it, at the job's address. One
 * address is one application, so a job saved again is the same one.
 */

/** The longest a source's own name for a listing is kept (`JobFields.sourceId`). */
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

/**
 * Keeps a job saved from a page and the application for it at Saved, and gives the application.
 * A job already kept from that address gets what was read now; an application already kept there
 * keeps where it stands, its own title and what it went with, and is linked to the job.
 */
export async function saveJob(
  db: AppDb,
  { job, address }: { job: JobOnPage; address: string },
): Promise<ApplicationRecord> {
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
    const kept = await jobs.keep(listing);
    // Its own listing's posting, or the one from the page where the job has none: another
    // source's stays, as the feed keeps it.
    const before = await db.postings.get(kept.id);
    const posting = KeptPosting.safeParse({ jobId: kept.id, from, stamp, parts: job.parts });
    if (before === undefined || before.parts.length === 0 || before.from === from) {
      await db.postings.put(
        posting.success ? posting.data : { jobId: kept.id, from, stamp, parts: [] },
      );
    }
    const application = await records.at(page);
    return records.keep({
      address: page,
      // A title its own page gave stays; one it never gave is the job's.
      title:
        application === undefined || application.title === '' ? listing.title : application.title,
      jobId: kept.id,
      ...(application?.company === undefined && listing.company !== ''
        ? { company: listing.company }
        : {}),
    });
  });
}

/**
 * The application kept for the job at a tab's address, known from the address alone, nothing
 * read: on LinkedIn, the job open there, by its own page's address, whatever list it's open in.
 */
export function savedFor(db: AppDb, address: string): Promise<ApplicationRecord | undefined> {
  return new RecordsRepository(db).at(linkedInJobAddress(address) ?? address);
}
