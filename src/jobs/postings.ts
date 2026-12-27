import { z } from 'zod';
import {
  POSTING_READER,
  PostingPartSchema,
  type Markup,
  type PostingPart,
} from '../boards/description';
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
    /** When its source last changed it, where the source fetches it apart (`PostingToFetch`). */
    revision: z.string().max(100).exactOptional(),
    /** When it was read, where its source has it read again or let go in time. */
    readAt: z.number().int().positive().exactOptional(),
    /** Which reading of markup kept it (`POSTING_READER`); none for the first. */
    reader: z.number().int().positive().exactOptional(),
    /**
     * None where the posting had no lines or was longer than fillfree keeps: the row stays so the
     * same markup isn't fetched or read again, and reads as a job with no posting.
     */
    parts: z.array(PostingPartSchema),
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

/**
 * A posting its source gives only when asked, a job at a time, as Greenhouse's does: when the
 * source last changed it, so it's fetched only where that's new (and at every refresh where the
 * source doesn't say), and how to fetch its markup. Nothing fetched is nothing kept, and it's
 * asked again at the next refresh.
 */
export interface PostingToFetch {
  revision?: string;
  /** When it's fetched, where its source has it read again or let go in time. */
  readAt?: number;
  fetch: () => Promise<readonly Markup[] | undefined>;
}

/** A listing by its source and its source's name for it, as `listedKey` reads one. */
interface Listed {
  source: string;
  sourceId: string;
}

/**
 * Keeps a listing's posting for the job it's kept as, reading its markup with `parse` (here, or
 * in the offscreen document) only where it's new or changed, and fetching a posting to fetch
 * only where its revision is. The job's own listing's posting
 * comes first: another source's is kept only where the job has none, and a later one from a
 * third source doesn't replace it. A posting with no lines, or longer than fillfree keeps, is kept
 * as none, in place of one its listing gave before but not of another listing's.
 */
export function postingKeeper(
  db: AppDb,
  parse: (pieces: readonly Markup[]) => Promise<PostingPart[]>,
) {
  return async (
    job: Listed & { id: string },
    listing: Listed,
    posting: readonly Markup[] | PostingToFetch,
  ): Promise<void> => {
    const from = listedKey(listing);
    // Whether none from this listing may stand where `kept` is, and whether a posting may.
    const mayClear = (kept: KeptPosting | undefined) =>
      kept === undefined || kept.parts.length === 0 || kept.from === from;
    const mayReplace = (kept: KeptPosting | undefined) => mayClear(kept) || from === listedKey(job);
    const before = await db.postings.get(job.id);
    if (!mayReplace(before)) return;
    // Its own listing's, as this reader read it: one an older reader read is read again.
    const same = before?.from === from && before.reader === POSTING_READER ? before : undefined;
    let pieces: readonly Markup[];
    let revision: string | undefined;
    let readAt: number | undefined;
    if ('fetch' in posting) {
      if (posting.revision !== undefined && same?.revision === posting.revision) return;
      const fetched = await posting.fetch();
      if (fetched === undefined) return;
      pieces = fetched;
      ({ revision, readAt } = posting);
    } else {
      pieces = posting;
    }
    const stamp = await stampOf(pieces);
    if (same?.stamp === stamp && same.revision === revision) {
      if (readAt !== undefined) await db.postings.update(job.id, { readAt });
      return;
    }
    const fields = {
      jobId: job.id,
      from,
      stamp,
      ...(revision !== undefined && { revision }),
      ...(readAt !== undefined && { readAt }),
      reader: POSTING_READER,
    };
    const read = KeptPosting.safeParse({ ...fields, parts: await parse(pieces) });
    const row = read.success ? read.data : KeptPosting.safeParse({ ...fields, parts: [] }).data;
    // Decided again as it's written: another keep may have written the job's posting while this
    // one was read.
    await db.transaction('rw', db.postings, async () => {
      const kept = await db.postings.get(job.id);
      if (row === undefined) {
        if (kept?.from === from) await db.postings.delete(job.id);
      } else if (row.parts.length > 0 ? mayReplace(kept) : mayClear(kept)) {
        await db.postings.put(row);
      }
    });
  };
}
