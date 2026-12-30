import { z } from 'zod';
import { inCharacters, plainWords } from '../feed/plain-words';
import type { Markup } from './description';
import { askPage } from './lookup';

/*
 * Work at a Startup, Y Combinator's board of its companies' jobs. Each job has a page there that
 * anyone can read, with all it says of the job as data for the page to draw itself from. A job is
 * applied to there too, by whoever has an account with it.
 */

const WORK_AT_A_STARTUP = 'https://www.workatastartup.com';

/** A job's page there, by the number it goes by. */
export const workAtAStartupPage = (job: string): string =>
  `${WORK_AT_A_STARTUP}/jobs/${encodeURIComponent(job)}`;

/** What one of its pages is drawn from, as data: nothing where the page has none that can be read. */
export function dataOnPage(page: string): unknown {
  try {
    return JSON.parse(inCharacters(/\sdata-page="([^"]*)"/.exec(page)?.[1] ?? ''));
  } catch {
    return undefined;
  }
}

/** Words a page says, or nothing where it says none, or in another shape: never the job for it. */
const Said = z.string().trim().min(1).optional().catch(undefined);

/** What a job's page says of it, and of its company, beyond what its company's list has. */
const JobPage = z.object({
  props: z.object({
    job: z.object({
      descriptionHtml: z.string().min(1),
      interviewProcessHtml: Said,
      skills: z.array(z.string()).catch([]),
      jobType: Said,
      minExperience: Said,
      sponsorsVisa: Said,
      salaryRange: Said,
      equityRange: Said,
    }),
    company: z.object({
      description: Said,
      hiringDescriptionHtml: Said,
      techDescriptionHtml: Said,
    }),
  }),
});

/** Words as markup that says them. */
const asMarkup = (words: string): string => words.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

/**
 * Some of a page's markup, under a heading: nothing where it has no words. It's flat, as the fit goes
 * by the heading nearest to a line, and one of its own ("Requirements") would ask it of the job.
 */
const under = (heading: string, markup: string): Markup[] =>
  plainWords(markup) === '' ? [] : [{ markup, under: [heading], flat: true }];

/** What a page says one thing at a time, each of them there is, as a list. */
const listOf = (said: readonly (string | false | undefined)[]): string =>
  `<ul>${said.map((one) => (one ? `<li>${asMarkup(one)}</li>` : '')).join('')}</ul>`;

/** Whether what a job says of experience asks for no years: "Any (new grads ok)". */
export const takesGraduates = (experience: string): boolean =>
  /^any\b.*\bnew grads? ok\b/i.test(experience);

/** How much of what a company says of itself is looked for in a job's own words. */
const TELLING = 80;

/** A job's posting, from what its page is drawn from: nothing where that isn't a job's. */
export function workAtAStartupPosting(data: unknown): Markup[] | undefined {
  const page = JobPage.safeParse(data).data?.props;
  if (page === undefined) return undefined;
  const { job, company } = page;
  const { minExperience: experience = '', sponsorsVisa: visa } = job;
  const { salaryRange: salary, equityRange: equity } = job;
  const isYears = /^\d+\+? years?$/.test(experience);
  // Many say it in each job's words as well.
  const { description = '', hiringDescriptionHtml: ofItself = '' } = company;
  const isSaid = plainWords(job.descriptionHtml).includes(plainWords(ofItself).slice(0, TELLING));
  return [
    { markup: job.descriptionHtml },
    // Headings as postings write them, so the fit knows what's asked from what isn't.
    ...under(
      'Skills and experience',
      listOf([
        ...job.skills,
        isYears && `${experience} of experience`,
        takesGraduates(experience) && '0+ years of experience',
      ]),
    ),
    ...under(
      'Pay, visa and hours',
      listOf([
        salary && `Salary: ${salary}`,
        equity && `Equity: ${equity}`,
        visa && `Visa: ${visa}`,
        job.jobType,
        !isYears && experience !== '' && `Experience: ${experience}`,
      ]),
    ),
    ...under('Interview process', job.interviewProcessHtml ?? ''),
    ...under('About the company', `<p>${asMarkup(description)}</p>${isSaid ? '' : ofItself}`),
    ...under('About the company’s technology', company.techDescriptionHtml ?? ''),
  ];
}

/** The posting of the job at a page there, asked for: nothing where it's closed, or can't be had. */
export const workAtAStartupMarkup = async (
  page: string,
  send: typeof fetch,
): Promise<Markup[] | undefined> =>
  workAtAStartupPosting(dataOnPage((await askPage(page, send)) ?? ''));
