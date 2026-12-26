import type { PostingPart } from '../../boards/description';
import type { CompanyHere } from '../../companies/here';
import { asksOf, type PostingAsks } from '../../jobs/fit/asks';
import type { JobFit } from '../../jobs/fit/fit';
import type { Job } from '../../jobs/job';
import type { KeptPosting } from '../../jobs/postings';
import type { FitInUse } from '../feed/fit-scores';
import { jobOfTitle } from '../../companies/job-named';

/*
 * A job's fit for the side panel, worked out as the Jobs page works it out for the same job,
 * against the same profile, so both say one thing: of the job at an application's address, and of
 * one kept already. At an address, where the tracker ties the address to a job in the feed, from that job and its kept posting;
 * else from the page's title, less the company it names, and the posting read from its board.
 */

/** A job's fit, and the name of the profile it's against, where more than one is kept. */
export interface FitHere extends JobFit {
  named?: string | undefined;
}

/** The fit of a job against the profile in use, and the jobs of the feed with their postings. */
interface Kept {
  /** The fit against the profile in use; none where there's no profile to measure. */
  fitInUse: () => Promise<FitInUse | undefined>;
  jobAt: (jobId: string) => Promise<Job | undefined>;
  /** A feed job's posting, as the feed keeps it. */
  keptAt: (jobId: string) => Promise<KeptPosting | undefined>;
}

/** The job a record is for, and what its posting asks for where one is kept. */
async function keptJob(
  { jobAt, keptAt }: Pick<Kept, 'jobAt' | 'keptAt'>,
  record: { jobId?: string | undefined } | undefined,
) {
  const job = record?.jobId === undefined ? undefined : await jobAt(record.jobId);
  if (job === undefined) return {};
  return { job, asks: asksOf(job, (await keptAt(job.id))?.parts ?? []) };
}

/** What a posting asks for, measured against a profile, under the profile's name. */
function against(fit: FitInUse, asks: PostingAsks | undefined): FitHere | undefined {
  const found = asks && fit.of(asks);
  return found && { ...found, named: fit.named };
}

/** The fit of the job an application is for, by the application's ID, from what's kept alone. */
export function fitOfKept({
  recordOf,
  ...kept
}: Kept & {
  recordOf: (id: string) => Promise<{ jobId?: string | undefined } | undefined>;
}) {
  return async (id: string): Promise<FitHere | undefined> => {
    const fit = await kept.fitInUse();
    if (fit === undefined) return undefined;
    const { asks } = await keptJob(kept, await recordOf(id));
    return against(fit, asks);
  };
}

export function fitHere({
  recordAt,
  postingFor,
  companyAt,
  ...kept
}: Kept & {
  /** The tracker's record of the application at an address, for the job it's for. */
  recordAt: (address: string) => Promise<{ jobId?: string | undefined } | undefined>;
  /** The posting at an address, read from its board, and the company that posted it. */
  postingFor: (
    address: string,
  ) => Promise<{ company: string; parts: readonly PostingPart[] } | undefined>;
  /** The company the application at an address is for, whose page has this title. */
  companyAt: (address: string, title: string) => Promise<Pick<CompanyHere, 'names'> | undefined>;
}) {
  /** The fit of the job at `address`, whose page is called `title`; none where it has none. */
  return async (address: string, title: string): Promise<FitHere | undefined> => {
    const fit = await kept.fitInUse();
    if (fit === undefined) return undefined;
    const { job, asks } = await keptJob(kept, await recordAt(address));
    if (asks !== undefined) return against(fit, asks);
    const posting = await postingFor(address);
    if (posting === undefined || posting.parts.length === 0) return undefined;
    // The title as the heading has it: "Job Application for" and the company's name in it would
    // count as words of the job's own.
    const named = job ?? {
      title: jobOfTitle(title, address, (await companyAt(address, title))?.names).title,
      company: posting.company,
      place: '',
    };
    return against(fit, asksOf(named, posting.parts));
  };
}
