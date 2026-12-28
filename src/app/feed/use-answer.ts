import { useEffect, useState, useSyncExternalStore } from 'react';
import { logger } from '../../lib/logger';
import type { AskedJobs } from './asked-jobs';

const UNTOLD = () => () => undefined;
const NOT_YET = () => 0;

/** An answer, and what it's the answer to. */
interface Given<T> {
  to: (jobs: AskedJobs) => Promise<T>;
  jobs: AskedJobs;
  is: T;
}

/**
 * What's asked of the jobs, as last answered: the answer before while the next is on its way, so
 * nothing on the page goes and comes back, with what it answers, for whoever needs this one alone.
 * Asked again as `ask` changes, and as more is known of the jobs.
 */
export function useAnswer<T>(
  jobs: AskedJobs | undefined,
  ask: (jobs: AskedJobs) => Promise<T>,
): Given<T> | undefined {
  const version = useSyncExternalStore(jobs?.subscribe ?? UNTOLD, jobs?.version ?? NOT_YET);
  const [given, setGiven] = useState<Given<T>>();
  useEffect(() => {
    if (jobs === undefined) return undefined;
    let isWanted = true;
    ask(jobs).then(
      (is) => {
        if (isWanted) setGiven({ to: ask, jobs, is });
      },
      (error: unknown) => {
        logger.warn('Jobs: something asked of the jobs wasn’t answered', error);
      },
    );
    return () => {
      isWanted = false;
    };
  }, [jobs, ask, version]);
  return given;
}
