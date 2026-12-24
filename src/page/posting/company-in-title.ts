import { postingAt } from '../../boards/posting';
import { companyInTitle } from '../../companies/in-title';
import type { JobOnPage } from './job';

/**
 * A job as its page gave it, with its company from the page's title where the page gave none and
 * is on that company's own board, as the side panel's heading names it (`companyHere`).
 */
export function withTitlesCompany(job: JobOnPage, page: { title: string; address: string }) {
  const board = postingAt(page.address)?.company;
  if (job.company !== '' || board === undefined) return job;
  return { ...job, company: companyInTitle(page.title, board) ?? '' };
}
