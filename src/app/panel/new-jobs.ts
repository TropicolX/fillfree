import type { Job } from '../../jobs/job';
import type { JobsRepository } from '../../jobs/jobs-repository';
import { logger } from '../../lib/logger';
import type { SettingsRepository } from '../../storage/settings';
import type { Card } from '../applications/board';
import { live, type Live } from '../live';

/*
 * The jobs kept since the person last looked at the Jobs page, for the side panel away from a
 * job (DESIGN 7, "New jobs in the panel, away from a job").
 */

/** As many as the panel lists; the rest are a link to the Jobs page. */
export const MOST_NEW = 3;

/** A job as the panel names it. */
export type NewJob = Pick<Job, 'id' | 'title' | 'company' | 'place'>;

/** What the panel reads: the jobs kept since the last look, the last kept first, and whether any is. */
export interface Kept {
  since: readonly NewJob[];
  any: boolean;
}

/**
 * What the panel shows: a line where no job is kept at all, as on a first run, or the newest
 * of those kept since the last look and how many more there are.
 */
export type NewJobs = { is: 'none-yet' } | { is: 'new'; jobs: readonly NewJob[]; more: number };

/**
 * The new jobs as the panel shows them, leaving out any already in the person's applications,
 * at whatever stage: nothing where none is left, as they've seen the rest on the Jobs page.
 */
export function newJobsOf(
  { since, any }: Kept,
  cards: readonly Pick<Card, 'jobId'>[],
): NewJobs | undefined {
  if (!any) return { is: 'none-yet' };
  const applied = new Set(cards.map(({ jobId }) => jobId));
  const left = since.filter(({ id }) => !applied.has(id));
  if (left.length === 0) return undefined;
  return { is: 'new', jobs: left.slice(0, MOST_NEW), more: Math.max(0, left.length - MOST_NEW) };
}

/**
 * The jobs kept since the last look, kept read as the background keeps more and as the Jobs page
 * is looked at: nothing until first read, "unread" while it can't be before then, logged once
 * as it starts failing.
 */
export function keptView(
  jobs: Pick<JobsRepository, 'keptSince' | 'count'>,
  settings: Pick<SettingsRepository, 'get'>,
  { retry }: { retry?: number } = {},
): Live<Kept | 'unread' | undefined> {
  let failing = false;
  return live<Kept | 'unread' | undefined>(
    async () => {
      try {
        const at = await settings.get('feedSeenAt');
        const [since, count] = await Promise.all([jobs.keptSince(at), jobs.count()]);
        failing = false;
        return { since, any: count > 0 };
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
