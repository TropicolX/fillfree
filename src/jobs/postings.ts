import { z } from 'zod';
import { PostingPartSchema, type Markup, type PostingPart } from '../boards/description';
import type { AppDb } from '../storage/db';
import { listedKey } from './job';

/*
 * Each job's posting as a source gave it, read into parts, so the fit, the job's detail and the
 * side panel have its words without asking the board again. In a table of its own, so the jobs
 * list reads without them, and left out of a backup: the next refresh brings them back.
 */

/** The most a posting's parts may hold, as JSON: the longest measured was about 8 KB. */
export const LONGEST_POSTING = 100_000;

/** A job's posting: its parts, the listing they're from, and a stamp of the markup read. */
export const KeptPosting = z
  .object({
    jobId: z.string().min(1),
    /** The listing it was read from (`listedKey`), as another source may give the same job. */
    from: z.string().min(1),
    /** The markup's SHA-256, so markup seen again unchanged isn't read again. */
    stamp: z.string().regex(/^[0-9a-f]{64}$/),
    parts: z.array(PostingPartSchema).min(1),
  })
  .refine(({ parts }) => JSON.stringify(parts).length <= LONGEST_POSTING, {
    error: 'This posting is longer than fillfree keeps.',
  });
export type KeptPosting = z.infer<typeof KeptPosting>;

/** The markup's SHA-256, in hex. */
async function stampOf(pieces: readonly Markup[]): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(pieces));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** A listing by its source and its source's name for it, as `listedKey` reads one. */
interface Listed {
  source: string;
  sourceId: string;
}

/**
 * Keeps a listing's posting for the job it's kept as, reading its markup with `parse` (here, or
 * in the offscreen document) only where it's new or changed. The job's own listing's posting
 * comes first: another source's is kept only where the job has none, and a later one from a
 * third source doesn't replace it. A posting with no lines, or longer than fillfree keeps, isn't
 * kept, and one its listing gave before is removed.
 */
export function postingKeeper(
  db: AppDb,
  parse: (pieces: readonly Markup[]) => Promise<PostingPart[]>,
) {
  return async (
    job: Listed & { id: string },
    listing: Listed,
    pieces: readonly Markup[],
  ): Promise<void> => {
    const from = listedKey(listing);
    // Whether this listing's posting may stand where this one is kept.
    const mayReplace = (kept: KeptPosting | undefined) =>
      kept === undefined || kept.from === from || from === listedKey(job);
    const before = await db.postings.get(job.id);
    if (!mayReplace(before)) return;
    const stamp = await stampOf(pieces);
    if (before?.from === from && before.stamp === stamp) return;
    const posting = KeptPosting.safeParse({
      jobId: job.id,
      from,
      stamp,
      parts: await parse(pieces),
    });
    // Decided again as it's written: another keep may have written the job's posting while this
    // one was read.
    await db.transaction('rw', db.postings, async () => {
      const kept = await db.postings.get(job.id);
      if (!mayReplace(kept)) return;
      if (posting.success) await db.postings.put(posting.data);
      else if (kept?.from === from) await db.postings.delete(job.id);
    });
  };
}
