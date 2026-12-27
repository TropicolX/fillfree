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
  // The longest at each end, as a name can hold what joins them: "Smith-Jones", on `smith`'s.
  job = joins(job).find(({ after }) => isCompany(after))?.before ?? job;
  job = joins(job).findLast(({ before }) => isCompany(before))?.after ?? job;
  job = job.trim();
  return job === '' ? whole : job;
}

/** Personio's words between a job and its company, in each language its pages can be in. */
const JOBS_AT = [
  'Jobs at',
  'Jobs bei',
  'Banen bij',
  'Trabajos en',
  'Treballs a',
  'Empregos em',
  'Postes à',
  'Offerte di lavoro a',
  'Posturi la',
  'Jobb på',
  'Jobber for',
  'Job hos',
  'Työpaikat –',
  'Stanowiska w',
  'Pracovní místa ve společnosti',
  'Pracovné miesta v',
  'Poslovi u',
  'Állások',
  'İş İlanları',
];

/**
 * What Workable adds to a form's title once it's drawn, "Harbour Pilot - Practice Studio -
 * Application", in each language it can be read in (from the page's own words, 2026-12-27).
 */
const ON_A_FORM =
  '(?:Application|Ansøgning|Bewerbung|Αίτηση|Solicitud|Candidatur[ae]|Sollicitatie)';

/** A title of a form on Workable, by what it ends in. */
export const WORKABLE_FORM = new RegExp(`\\s-\\s${ON_A_FORM}$`);

/**
 * How a board always writes its own page's title, and the company in it: "Job Application for
 * Harbour Pilot at Practice Studio", "Harbour Pilot @ Practice Studio". A company at the end is
 * after the last "at", "@" or dash, as a job's title can have one of its own. Where the board adds
 * words `jobNamed` doesn't know, `named` is the title without them.
 */
const WRITTEN: Partial<Record<Board, RegExp>> = {
  greenhouse: /^job application for\s.*\sat\s+(?<company>.+)$/i,
  ashby: /^.*\s@\s+(?<company>.+)$/,
  teamtailor: /^.+\s-\s+(?<company>.+)$/,
  // The company is the last part but for that, as a job can have a dash: "SG - Harbour Pilot - …".
  workable: new RegExp(
    `^(?<named>.+\\s-\\s(?!${ON_A_FORM}$)(?<company>.+?))(?:\\s-\\s${ON_A_FORM})?$`,
  ),
  // "Harbour Pilot | Jobs bei Practice Studio", or with no company, where its employer gave none.
  personio: new RegExp(`^(?<named>.+)\\s\\|\\s(?:${JOBS_AT.join('|')})(?:\\s+(?<company>.+))?$`),
  recruitee: /^(?<company>.+?)\s-\s/,
};

/**
 * Recruitee's forms, on a site of an employer's own too: "Practice Studio - Harbour Pilot -
 * Application", with the last in the page's language ("Bewerbung", "Sollicitatie").
 */
const RECRUITEE_FORM = {
  at: /^https:\/\/[^/]+\/(?:.+\/)?o\/[^/]+\/c\/new\/?(?:[?#]|$)/,
  title: /^(?<named>(?<company>.+?)\s-\s.+)\s-\s.+$/,
};

/**
 * Whether the title of the page at an address may name the company (`jobOfTitle`): one on a board,
 * or Recruitee's form on any site. Not LinkedIn's, whose tab can still have the last job's title.
 */
export const titleNamesCompany = (address: string): boolean =>
  postingAt(address) !== undefined || RECRUITEE_FORM.at.test(address);

/** LinkedIn's: "(2) Harbour Pilot | Practice Studio | LinkedIn", how many are unread first. */
const ON_LINKEDIN = /^(?:\(\d+\+?\)\s*)?(.+?)(?:\s\|\s([^|]+?))?\s\|\s*LinkedIn$/;

/**
 * The job a page is for, and its company where the title says, from the title and address its tab
 * gives (SPEC 4.11), for an application kept from its page: "Harbour Pilot", at "Practice Studio",
 * where the title is "Job Application for Harbour Pilot at Practice Studio". The company is the one
 * whose board it's on, as `companyInTitle` finds it, else the words where that board's own titles
 * have it. A title that's none of these is the job as it is, its board's words before it aside.
 * `known` is any names the company is known by already, taken off the job as well.
 */
export function jobOfTitle(
  title: string,
  address: string,
  known: readonly string[] = [],
): { title: string; company?: string } {
  const whole = title.trim();
  const onLinkedIn = ON_LINKEDIN.exec(whole);
  if (onLinkedIn !== null) {
    const [, job = '', company] = onLinkedIn;
    return { title: job.trim(), ...(company === undefined ? {} : { company: company.trim() }) };
  }
  const posting = postingAt(address);
  const name = posting?.company;
  const written = (
    RECRUITEE_FORM.at.test(address)
      ? RECRUITEE_FORM.title
      : posting === undefined
        ? undefined
        : WRITTEN[posting.board]
  )?.exec(whole)?.groups;
  // Without the board's own words, which a name in other letters can be taken to go with.
  const less = written?.['named'] ?? whole;
  const inTitle = name === undefined ? undefined : companyInTitle(less, name);
  // The board's pattern's, where it has the address's name in it, which can be only some of it.
  const whose = written?.['company']?.trim();
  const company =
    whose !== undefined && (inTitle === undefined || whose.includes(inTitle)) ? whose : inTitle;
  const names = companiesIn([company, ...known, name].filter((each) => each !== undefined));
  return {
    title: jobNamed(less, names),
    ...(company === undefined ? {} : { company }),
  };
}
