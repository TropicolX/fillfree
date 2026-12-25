import { postingAt, type Board } from '../boards/posting';
import { companyInTitle, JOIN } from './in-title';
import { companiesIn, sameCompany } from './names';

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

/**
 * How a board always writes its own page's title, the company in the first group: "Job Application
 * for Harbour Pilot at Practice Studio", "Harbour Pilot @ Practice Studio". The company is after
 * the last "at" or "@", as a job's title can have one of its own.
 */
const WRITTEN: Partial<Record<Board, RegExp>> = {
  greenhouse: /^job application for\s.*\sat\s+(.+)$/i,
  ashby: /^.*\s@\s+(.+)$/,
};

/** LinkedIn's: "(2) Harbour Pilot | Practice Studio | LinkedIn", how many are unread first. */
const ON_LINKEDIN = /^(?:\(\d+\+?\)\s*)?(.+?)(?:\s\|\s([^|]+?))?\s\|\s*LinkedIn$/;

/**
 * The job a page is for, and its company where the title says, from the title and address its tab
 * gives (SPEC 4.11), for an application kept from its page: "Harbour Pilot", at "Practice Studio",
 * where the title is "Job Application for Harbour Pilot at Practice Studio". The company is the one
 * whose board it's on, as `companyInTitle` finds it, else the words where that board's own titles
 * have it. A title that's none of these is the job as it is, its board's words before it aside.
 */
export function jobOfTitle(title: string, address: string): { title: string; company?: string } {
  const whole = title.trim();
  const onLinkedIn = ON_LINKEDIN.exec(whole);
  if (onLinkedIn !== null) {
    const [, job = '', company] = onLinkedIn;
    return { title: job.trim(), ...(company === undefined ? {} : { company: company.trim() }) };
  }
  const posting = postingAt(address);
  if (posting === undefined) return { title: jobNamed(whole) };
  const { board, company: name } = posting;
  const company =
    (name === undefined ? undefined : companyInTitle(whole, name)) ??
    WRITTEN[board]?.exec(whole)?.[1]?.trim();
  const names = companiesIn([company, name].filter((each) => each !== undefined));
  return { title: jobNamed(whole, names), ...(company === undefined ? {} : { company }) };
}
