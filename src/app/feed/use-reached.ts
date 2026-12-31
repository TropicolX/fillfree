import { useCallback, useEffect, useRef } from 'react';
import type { SearchedBy } from '../../job-board/job-list';
import type { AskedJobs } from './asked-jobs';

/**
 * Has the jobs made ready for a search as someone reaches for the way to it, and any that take their
 * place later: read for the first letter typed, or the first filter chosen, millions of jobs would
 * hold it up.
 */
export function useReached(jobs: AskedJobs | undefined): (by: SearchedBy) => void {
  const reached = useRef(new Set<SearchedBy>());
  const make = useCallback(
    (by: SearchedBy) => {
      // What goes wrong with it does so for whatever's asked next too, which says so.
      jobs?.ready(by).catch(() => undefined);
    },
    [jobs],
  );
  useEffect(() => {
    for (const by of reached.current) make(by);
  }, [make]);
  return useCallback(
    (by) => {
      if (reached.current.has(by)) return;
      reached.current.add(by);
      make(by);
    },
    [make],
  );
}
