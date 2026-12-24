import type { Job } from '../../jobs/job';
import type { JobsRepository } from '../../jobs/jobs-repository';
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
}

/** What the panel shows of those kept since the last look, and how many more there are. */
export interface NewJobs {
  jobs: readonly NewJob[];
  more: number;
}

/** The new jobs less any already in the person's applications, at whatever stage. */
export function notApplied(
  since: readonly NewJob[],
  cards: readonly Pick<Card, 'jobId'>[],
): readonly NewJob[] {
  const applied = new Set(cards.map(({ jobId }) => jobId));
  return since.filter(({ id }) => !applied.has(id));
}

/**
 * Of the new jobs `left`, those the panel shows: the best fits among the newest, or the newest
 * where there's no fit to go by. Nothing where none is left, as they've seen the rest on the
 * Jobs page.
 */
export function newJobsOf(
  left: readonly NewJob[],
  scoreOf: (id: string) => number | undefined = () => undefined,
): NewJobs | undefined {
  if (left.length === 0) return undefined;
  const best = byFit(left.slice(0, MOST_SCORED), scoreOf);
  return { jobs: best.slice(0, MOST_NEW), more: Math.max(0, left.length - MOST_NEW) };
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
