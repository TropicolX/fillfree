import type { PostingPart } from '../../boards/description';
import type { CompanyHere } from '../../companies/here';
import { asksOf } from '../../jobs/fit/asks';
import type { Job } from '../../jobs/job';
import type { KeptPosting } from '../../jobs/postings';
import type { FitInUse } from '../feed/fit-scores';
import { jobNamed } from './job-named';

/*
 * The fit of the job at an application's address, for the side panel's heading: worked out as the
 * Jobs page works it out for the same job, against the same profile, so both give one number.
 * Where the tracker ties the address to a job in the feed, from that job and its kept posting;
 * else from the page's title, less the company it names, and the posting read from its board.
 */

export function fitHere({
  fitInUse,
  recordAt,
  jobAt,
  keptAt,
  postingFor,
  companyAt,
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
  /** The company the application at an address is for, whose page has this title. */
  companyAt: (address: string, title: string) => Promise<Pick<CompanyHere, 'names'> | undefined>;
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
    // The title as the heading has it: "Job Application for" and the company's name in it would
    // count as words of the job's own.
    const named = job ?? {
      title: jobNamed(title, (await companyAt(address, title))?.names),
      company: posting.company,
      place: '',
    };
    const asks = asksOf(named, posting.parts);
    return asks && fit.of(asks)?.score;
  };
}
