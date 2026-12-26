import { figure } from '../../lib/written-in';

/** "1 job", "39,805 jobs". */
export const jobsCount = (count: number): string =>
  count === 1 ? '1 job' : `${figure(count)} jobs`;
