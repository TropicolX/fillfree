import { companyAsked } from '../../jobs/company-asked';
import type { Job } from '../../jobs/job';
import type { JobsRepository } from '../../jobs/jobs-repository';
import { sameTitle } from '../../jobs/same-title';
import { logger } from '../../lib/logger';
import type { SettingsRepository } from '../../storage/settings';
import type { Card } from '../applications/board';
import { byFit } from '../feed/fit-order';
import { live, type Live } from '../live';

/*
 * The jobs kept since the person last looked at the Jobs page, for the side panel away from a
 * job (DESIGN 7, "New jobs in the panel, away from a job").
 */

/** As many as the panel lists; the rest are a link to the Jobs page. */
export const MOST_NEW = 3;

/** The most new jobs whose fits are worked out, the newest: a first read of many boards is hundreds. */
export const MOST_SCORED = 100;

/** A job as the panel names it. */
export type NewJob = Pick<Job, 'id' | 'title' | 'company' | 'place'>;

/** What the panel reads: the jobs kept since the last look, the last kept first, and whether any is. */
export interface Kept {
  since: readonly NewJob[];
  any: boolean;
  /** The fit scores of the newest, by their ids, where asked for and there's a profile to measure. */
  fits?: ReadonlyMap<string, number>;
}

/** What the panel shows of those kept since the last look, and whether there are more. */
export interface NewJobs {
  jobs: readonly NewJob[];
  hasMore: boolean;
}

/**
 * The jobs without those that are one before them in another place: at the same company, with the
 * same title (DESIGN 7, "One row for a job in many places").
 */
function eachOnce(jobs: readonly NewJob[]): NewJob[] {
  const seen = new Set<string>();
  return jobs.filter(({ title, company }) => {
    const at = companyAsked(company);
    const one = JSON.stringify([at, sameTitle(title)]);
    if (at !== '' && seen.has(one)) return false;
    seen.add(one);
    return true;
  });
}

/**
 * The new jobs the panel shows, leaving out any already in the person's applications, at whatever
 * stage: the best fits, or the newest where there's no fit to go by, one in many places once.
 * Nothing where none is left, as they've seen the rest on the Jobs page.
 */
export function newJobsOf(
  { since, fits }: Pick<Kept, 'since' | 'fits'>,
  cards: readonly Pick<Card, 'jobId'>[],
): NewJobs | undefined {
  const applied = new Set(cards.map(({ jobId }) => jobId));
  const left = since.filter(({ id }) => !applied.has(id));
  if (left.length === 0) return undefined;
  const best = byFit(left, (id) => fits?.get(id));
  const jobs = eachOnce(best).slice(0, MOST_NEW);
  return { jobs, hasMore: left.length > jobs.length };
}

/**
 * The jobs kept since the last look, kept read as the background keeps more and as the Jobs page
 * is looked at: nothing until first read, "unread" while it can't be before then, logged once
 * as it starts failing. With `fitsOf`, the fits of the newest are read with them, so both show at
 * once, and again as a posting comes in after its job or the profile changes; fits that can't be
 * read leave the jobs without.
 */
export function keptView(
  jobs: Pick<JobsRepository, 'keptSince' | 'count'>,
  settings: Pick<SettingsRepository, 'get'>,
  {
    retry,
    fitsOf,
  }: {
    retry?: number;
    /** The fit scores of jobs, by their ids (`newJobFits`). */
    fitsOf?: (jobs: readonly NewJob[]) => Promise<ReadonlyMap<string, number> | undefined>;
  } = {},
): Live<Kept | 'unread' | undefined> {
  let failing = false;
  let unfitted = false;
  const fitted = async (since: readonly NewJob[]) => {
    try {
      const fits = await fitsOf?.(since.slice(0, MOST_SCORED));
      unfitted = false;
      return fits;
    } catch (error) {
      if (!unfitted) logger.warn('Side panel: the new jobs’ fits couldn’t be read', error);
      unfitted = true;
      return undefined;
    }
  };
  return live<Kept | 'unread' | undefined>(
    async () => {
      try {
        const at = await settings.get('feedSeenAt');
        const [since, count] = await Promise.all([jobs.keptSince(at), jobs.count()]);
        failing = false;
        const fits = await fitted(since);
        return { since, any: count > 0, ...(fits !== undefined && { fits }) };
      } catch (error) {
        if (!failing) logger.error('Side panel: the new jobs couldn’t be read', error);
        failing = true;
        throw error;
      }
    },
    undefined,
    { failed: { value: 'unread' }, ...(retry === undefined ? {} : { retry }) },
  );
}
