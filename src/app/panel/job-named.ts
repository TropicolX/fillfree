import { DOT } from '../../lib/text';

/** A board's words before the job in a page's title: "Job Application for", "Application:". */
const LEAD = /^(?:job\s+)?application(?:\s+form)?\s*(?:for\b|[:\-–—|])\s*/i;

/** What joins a job and its company in a page's title: "at", "@", a dash, a bar, a dot, a colon. */
const JOIN = String.raw`(?:\bat\b|@|[\-–—|·:,])`;

const escaped = (words: string) => words.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

/**
 * The job an application's page is for, from the page's title, as the panel's heading names it
 * (DESIGN 7, "The job heading in the side panel"): without a board's "Job Application for" before
 * it, nor the company and what joins it, at either end, where the company is known. "Job
 * Application for Harbour Pilot at Practice Studio", at Practice Studio, is "Harbour Pilot".
 * Where that would leave nothing, the title as it is.
 */
export function jobNamed(title: string, company?: string): string {
  const whole = title.trim();
  let job = whole.replace(LEAD, '');
  const name = company?.trim() ?? '';
  if (name !== '') {
    const at = escaped(name);
    job = job
      .replace(new RegExp(String.raw`\s*${JOIN}\s*${at}\s*$`, 'i'), '')
      .replace(new RegExp(String.raw`^\s*${at}\s*${JOIN}\s*`, 'i'), '');
  }
  job = job.trim();
  return job === '' ? whole : job;
}

/** The words over the job in the heading: what the panel is doing, then the company, if known. */
export const overJob = (doing: string, company?: string): string =>
  company === undefined || company.trim() === '' ? doing : `${doing}${DOT}${company.trim()}`;
