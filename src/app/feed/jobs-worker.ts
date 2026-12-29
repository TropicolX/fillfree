import { logger } from '../../lib/logger';
import { jobsOver } from './jobs-over-port';
import type { ReadJobs } from './read-jobs';

/** The worker by its script's address (`src/entrypoints/job-list.ts`), started. */
function started(script: string, broke: (error: unknown) => void): Worker {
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
}

/** Reads the Jobs page's jobs in a worker of their own. */
export const jobsInWorker = (script: string): ReadJobs =>
  jobsOver((broke) => started(script, broke));

/** The same for `readBy` alone: the worker and every job in it are let go of once that's done. */
export async function withJobsInWorker(
  script: string,
  readBy: (read: ReadJobs) => Promise<void>,
): Promise<void> {
  const workers: Worker[] = [];
  try {
    await readBy(
      jobsOver((broke) => {
        const worker = started(script, broke);
        workers.push(worker);
        return worker;
      }),
    );
  } finally {
    for (const worker of workers) worker.terminate();
  }
}
