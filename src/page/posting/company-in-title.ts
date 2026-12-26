import { postingAt } from '../../boards/posting';
import { jobOfTitle } from '../../companies/job-named';
import type { JobOnPage } from './job';

/**
 * A job as its page gave it, with its company from the page's title where the page gave none and
 * is on that company's own board, as the side panel's heading names it (`companyHere`).
 */
export function withTitlesCompany(job: JobOnPage, page: { title: string; address: string }) {
  if (job.company !== '' || postingAt(page.address) === undefined) return job;
  return { ...job, company: jobOfTitle(page.title, page.address).company ?? '' };
}
