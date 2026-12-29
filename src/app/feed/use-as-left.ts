import { useEffect } from 'react';
import type { AllOf, JobsOrder } from '../../job-board/job-list';
import type { ListAsLeft } from './as-left';
import type { AskedJobs, AskedPage } from './asked-jobs';
import type { FitInUse } from './fit-scores';

/** How long after the list has changed it's kept, in milliseconds, so the page is drawn first. */
const KEEP_AFTER = 500;

/**
 * Keeps the Jobs page's list for the next time the page opens (`listAsLeft`): what it opened with
 * this time, `listed`, or as that is now. It isn't kept while some of it is still to come.
 */
export function useKeptAsLeft(
  asLeft: ListAsLeft | undefined,
  fit: FitInUse | undefined,
  all: AllOf,
  /** None while the page shows anything else, such as what a search finds. */
  listed: (AskedPage & { jobs: AskedJobs; inOrder: JobsOrder }) | undefined,
): void {
  useEffect(() => {
    if (asLeft === undefined || listed === undefined || all.count === 0) return;
    const { jobs, inOrder: order } = listed;
    const { read: known } = jobs;
    if (known.isAsLeft === true || known.lacksFits === true || known.coming.length > 0) return;
    // Even where they've gone on to something else by then.
    setTimeout(() => {
      void asLeft.keep(fit, { known, all, page: listed, order });
    }, KEEP_AFTER);
  }, [asLeft, fit, all, listed]);
}
