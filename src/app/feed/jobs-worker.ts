import { logger } from '../../lib/logger';
import { jobsOver } from './jobs-over-port';
import type { ReadJobs } from './read-jobs';

/**
 * Reads the Jobs page's jobs in a worker of their own, by its script's address
 * (`src/entrypoints/job-list.ts`).
 */
export const jobsInWorker = (script: string): ReadJobs =>
  jobsOver((broke) => {
    const worker = new Worker(script);
    worker.onerror = ({ error, message }) => {
      // One that didn't load says nothing of why.
      const why: unknown = error ?? new Error(message || 'The worker didn’t start.');
      logger.error('Jobs: the list’s worker broke', why);
      // It would live on with every job in it, though nothing more is asked of it.
      worker.terminate();
      broke(why);
    };
    return worker;
  });
