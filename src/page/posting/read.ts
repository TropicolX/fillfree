import { isLinkedIn } from '../layer/layer';
import { withTitlesCompany } from './company-in-title';
import type { JobOnPage } from './job';
import { jobOnPage } from './job-on-page';
import { linkedInJobAddress, linkedInJobOn } from './linkedin-job';

/**
 * The job on a page and its address, as fillfree's script there reads them at the person's press
 * (SPEC 4.11): on LinkedIn, the job open there and its own page's address, whatever list it was
 * opened from; on any other page, the job it shows and its address, with the company the page's
 * title names where nothing else on it did. No job where nothing on the page reads as one.
 */
export function postingOn(page: Document): { job?: JobOnPage; address: string } {
  const at = new URL(page.location.href);
  at.hash = '';
  const onLinkedIn = isLinkedIn(at.hostname);
  const job = onLinkedIn ? linkedInJobOn(page, at.href) : jobOnPage(page);
  const address = (onLinkedIn ? linkedInJobAddress(at.href) : undefined) ?? at.href;
  if (job === undefined) return { address };
  return { job: withTitlesCompany(job, { title: page.title, address }), address };
}
