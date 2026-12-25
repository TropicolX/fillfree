import { useMemo, useState, useSyncExternalStore } from 'react';
import { STRONG_FIT } from '../../jobs/fit/fit';
import type { Job } from '../../jobs/job';
import type { FitScores } from './fit-scores';

/** The orders the Jobs list takes: newest first, as read, or best fit first. */
export type JobsOrder = 'newest' | 'fit';

/**
 * Jobs with the best fit first: the highest score first, those with equal ones in the order
 * given (newest first, as the list is read), and jobs with no score last, in that order too.
 */
export function byFit<T extends Pick<Job, 'id'>>(
  jobs: readonly T[],
  scoreOf: (id: string) => number | undefined,
): T[] {
  return jobs
    .map((job, at) => ({ job, at, score: scoreOf(job.id) ?? -1 }))
    .sort((one, other) => other.score - one.score || one.at - other.at)
    .map(({ job }) => job);
}

/** The ids of the jobs in best-fit order, and the jobs and scores they were ordered from. */
interface Held {
  all: readonly Job[];
  scores: FitScores;
  ids: readonly string[];
}

const UNTOLD = () => () => undefined;
const NOT_YET = () => 0;

/**
 * The jobs `found` among `all`, best fit first, once every one of `all` has its fit worked out:
 * until then none, so the list doesn't move as the scores come in. Read again ("Show new jobs"),
 * the list keeps the order it had, without the new jobs, until they're in too; then each takes
 * its place. A job looked up and kept since is the one shown, as the order holds ids. Without
 * `scores`, as where the list is newest first, it does nothing.
 */
export function useFitOrder(
  all: readonly Job[],
  found: readonly Job[],
  scores: FitScores | undefined,
): readonly Job[] | undefined {
  useSyncExternalStore(scores?.subscribe ?? UNTOLD, scores?.version ?? NOT_YET);
  const [held, setHeld] = useState<Held>();
  const done = scores?.tally(all) !== undefined;
  if (done && (held?.all !== all || held.scores !== scores)) {
    // Set as the page draws, React's way to keep state that follows its props.
    setHeld({ all, scores, ids: byFit(all, (id) => scores.of(id)).map(({ id }) => id) });
  }
  const current = held?.scores === scores ? held?.ids : undefined;
  return useMemo(() => {
    if (current === undefined) return undefined;
    const shown = new Map(found.map((job) => [job.id, job]));
    return current.flatMap((id) => shown.get(id) ?? []);
  }, [current, found]);
}

/**
 * The job drawn as the best of those `listed` best fit first (DESIGN 7, "The best job set as the
 * best job"): the first that fits well and hasn't been sent, if any. Picked as the list is put in
 * order and held till it's another list, so a job sent from its card keeps it.
 */
export function useBestJob(
  listed: readonly Job[] | undefined,
  scores: FitScores | undefined,
  sent: ReadonlyMap<string, unknown>,
): string | undefined {
  const [held, setHeld] = useState<{ of: readonly Job[]; id: string | undefined }>();
  if (listed === undefined || scores === undefined) return undefined;
  if (held?.of === listed) return held.id;
  // In fit order, so the first that hasn't gone is the best of them, or none fits well.
  const first = listed.find(({ id }) => !sent.has(id));
  const id = first && (scores.of(first.id) ?? 0) >= STRONG_FIT ? first.id : undefined;
  setHeld({ of: listed, id });
  return id;
}
