import { z } from 'zod';
import type { Markup } from './description';
import { ask } from './lookup';

/*
 * Himalayas, a board of many employers' remote jobs, as its public API gives them. Its terms ask
 * that each is shown with a link to it there, and applied to by that link, never an employer's page
 * in its place. Its API is read with the site's leave in SPEC 2.7, as it answers no other page.
 */

const HIMALAYAS = 'https://himalayas.app';

/** A job's page there, as its API links to it, by its company's name there and its own. */
export const himalayasPage = (company: string, job: string): string =>
  `${HIMALAYAS}/companies/${encodeURIComponent(company)}/jobs/${encodeURIComponent(job)}?utm_source=api`;

/**
 * The line each job's words end with there. A job says where it's from itself, with a link, and as
 * part of its posting this would read as something it asks for.
 */
const SIGNED = /<p>Originally posted on <a [^>]*>Himalayas<\/a><\/p>\s*$/;
/** A job's posting, from its words as the API gives them. */
export const himalayasPosting = (description: string): Markup[] => [
  { markup: description.replace(SIGNED, '') },
];

/** One job, as the API gives it: its words, which every job there has. */
const OneJob = z.object({ job: z.object({ description: z.string().min(1) }) });

/** The posting of the job at a page there, asked for: nothing where it's closed, or can't be had. */
export async function himalayasMarkup(
  page: string,
  send: typeof fetch,
): Promise<Markup[] | undefined> {
  const { pathname } = new URL(page);
  const answer = await ask(`${HIMALAYAS}/jobs/api${pathname}`, send);
  const found = OneJob.safeParse(answer).data;
  return found && himalayasPosting(found.job.description);
}
