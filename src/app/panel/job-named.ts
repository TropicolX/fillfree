import { JOIN } from '../../companies/in-title';
import { sameCompany } from '../../companies/names';
import { DOT } from '../../lib/text';

/** A board's words before the job in a page's title: "Job Application for", "Application:". */
const LEAD = /^(?:job\s+)?application(?:\s+form)?\s*(?:for\b|[:\-–—|])\s*/i;

/**
 * The job an application's page is for, from the page's title, as the panel's heading names it
 * (DESIGN 7, "The job heading in the side panel"): without a board's "Job Application for" before
 * it, nor the company and what joins it, at either end, by any name it's known by (`names`), as
 * companies' names are compared: "Harbour Ferries Ltd" is the "Harbour Ferries" of a title. "Job
 * Application for Harbour Pilot at Practice Studio", at Practice Studio, is "Harbour Pilot". Where
 * that would leave nothing, the title as it is.
 */
export function jobNamed(title: string, names: readonly string[] = []): string {
  const whole = title.trim();
  let job = whole.replace(LEAD, '');
  const isCompany = (words: string) => names.some((name) => sameCompany(words, name));
  const joins = (words: string) =>
    [...words.matchAll(new RegExp(JOIN, 'gi'))].map(({ 0: join, index }) => ({
      before: words.slice(0, index),
      after: words.slice(index + join.length),
    }));
  // Every run of words at each end, as a name can hold what joins them: "Smith-Jones".
  job = joins(job).find(({ after }) => isCompany(after))?.before ?? job;
  job = joins(job).find(({ before }) => isCompany(before))?.after ?? job;
  job = job.trim();
  return job === '' ? whole : job;
}

/** The words over the job in the heading: what the panel is doing, then the company, if known. */
export const overJob = (doing: string, company?: string): string =>
  company === undefined || company.trim() === '' ? doing : `${doing}${DOT}${company.trim()}`;
