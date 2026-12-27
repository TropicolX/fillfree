/*
 * The New Grad list: jobs for new graduates in North America, kept by hand on GitHub under the MIT
 * licence (README). It has each job's title, company, places and date, and a link to the employer's
 * own page through a short one of the list's. Programs are asked not to follow that, so where it
 * goes isn't known here, and there's no posting: the person reads it on the employer's page.
 */

/** The list itself, for whoever wants to see where a job is from. */
export const NEW_GRAD_LIST = 'https://github.com/vanshb03/New-Grad-2027';

/** Where a job on it goes on to its employer's own page, by its name in the list's links. */
export const newGradPage = (job: string): string =>
  `https://go.vansh.nyc/${encodeURIComponent(job)}`;
