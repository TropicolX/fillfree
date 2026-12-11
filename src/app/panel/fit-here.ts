import type { PostingPart } from '../../boards/description';
import { asksOf } from '../../jobs/fit/asks';
import type { Job } from '../../jobs/job';
import type { KeptPosting } from '../../jobs/postings';
import type { FitInUse } from '../feed/fit-scores';

/*
 * The fit of the job at an application's address, for the side panel's heading: worked out as the
 * Jobs page works it out for the same job, against the same profile, so both give one number.
 * Where the tracker ties the address to a job in the feed, from that job and its kept posting;
 * else from the page's title and the posting read from its board.
 */

export function fitHere({
  fitInUse,
  recordAt,
  jobAt,
  keptAt,
  postingFor,
}: {
  /** The fit against the profile in use; none where there's no profile to measure. */
  fitInUse: () => Promise<FitInUse | undefined>;
  /** The tracker's record of the application at an address, for the job it's for. */
  recordAt: (address: string) => Promise<{ jobId?: string | undefined } | undefined>;
  jobAt: (jobId: string) => Promise<Job | undefined>;
  /** A feed job's posting, as the feed keeps it. */
  keptAt: (jobId: string) => Promise<KeptPosting | undefined>;
  /** The posting at an address, read from its board, and the company that posted it. */
  postingFor: (
    address: string,
  ) => Promise<{ company: string; parts: readonly PostingPart[] } | undefined>;
}) {
  /** The job's fit score at `address`, whose page is called `title`; none where it has none. */
  return async (address: string, title: string): Promise<number | undefined> => {
    const fit = await fitInUse();
    if (fit === undefined) return undefined;
    const jobId = (await recordAt(address))?.jobId;
    const job = jobId === undefined ? undefined : await jobAt(jobId);
    const kept = job === undefined ? undefined : (await keptAt(job.id))?.parts;
    if (job !== undefined && kept !== undefined && kept.length > 0) {
      const asks = asksOf(job, kept);
      return asks && fit.of(asks)?.score;
    }
    const posting = await postingFor(address);
    if (posting === undefined || posting.parts.length === 0) return undefined;
    const asks = asksOf(job ?? { title, company: posting.company, place: '' }, posting.parts);
    return asks && fit.of(asks)?.score;
  };
}
