import type { BankEntry } from '../../bank/entry';
import type { Job } from '../../jobs/job';
import { applicationName, type ApplicationRecord } from '../../tracker/record';

/*
 * Where a story was used (SPEC 4.14's "see where each was used"): the applications that answered
 * with it, by the tracker's record of each, as the story shows them.
 */

/** An application a story was used in, as the story names it, and when it was used there. */
export interface UsedIn {
  id: string;
  name: string;
  at: number;
}

/** Reads what names an application: the tracker's record of it, and the job it's for. */
export interface Applications {
  record: (id: string) => Promise<ApplicationRecord | undefined>;
  job: (id: string) => Promise<Job | undefined>;
}

/** An application by the job it's for, where fillfree knows it, else as fillfree names it. */
function nameOf(record: ApplicationRecord, job: Job | undefined): string {
  if (job === undefined) return applicationName(record);
  return job.company.trim() === '' ? job.title : `${job.title} at ${job.company.trim()}`;
}

/**
 * The applications a story was used in, the latest first. One whose record is gone is left out, as
 * nothing's left to name it by.
 */
export async function usedIn(
  uses: BankEntry['uses'],
  applications: Applications,
): Promise<UsedIn[]> {
  const named = await Promise.all(
    uses.map(async ({ applicationId, at }) => {
      const record = await applications.record(applicationId);
      if (record === undefined) return [];
      const job = record.jobId === undefined ? undefined : await applications.job(record.jobId);
      return [{ id: applicationId, name: nameOf(record, job), at }];
    }),
  );
  return named.flat().sort((a, b) => b.at - a.at);
}

/** When a story was used: "4 Dec", with the year where it isn't this one ("4 Dec 2025"). */
export function usedOn(at: number, now: number, locale?: string): string {
  const then = new Date(at);
  const thisYear = then.getFullYear() === new Date(now).getFullYear();
  return then.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    ...(thisYear ? {} : { year: 'numeric' }),
  });
}
