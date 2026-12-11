import type { Driving } from '../agent/driver';
import type { Task } from '../ai/run-task';
import { logger } from '../lib/logger';
import type { Profile } from '../profiles/profile';
import { jobsLikeTask } from '../writing/jobs-like-the-role';

/*
 * A run's jobs like the role: for years in the kind of role applied for, the resume's jobs
 * their AI names as that kind of work (`jobsLikeTask`), for code to count. Where their AI couldn't
 * be asked, or there's no resume to name them from, nothing comes back, and the question is the
 * person's.
 */

/** What a run's jobs like the role come from, read afresh when a page asks. */
export interface RunJobsLike {
  /** The profile in use: the resume whose jobs are named. */
  profile: () => Promise<Profile | undefined>;
  /** The job's title, as the run has it. */
  job: string;
  /** The company hiring at an address, where it's known. */
  company: (address: string) => Promise<string | undefined>;
  /** The request on their AI, let go with `signal`. */
  run: (task: Task<string[]>, signal?: AbortSignal) => Promise<string[]>;
}

/**
 * The run's jobs like the role: the ids of the resume's jobs their AI names, checked in code. A
 * failure is logged with its cause, as the run goes on without.
 */
export function runJobsLike({
  profile,
  job,
  company,
  run,
}: RunJobsLike): NonNullable<Driving['jobsLike']> {
  return async (address, signal) => {
    const resume = await profile().catch(() => undefined);
    if (resume === undefined) return undefined;
    const hiring = await company(address).catch(() => undefined);
    const task = jobsLikeTask({
      profile: resume,
      job,
      ...(hiring === undefined ? {} : { company: hiring }),
    });
    // A resume with no jobs: none is like the role.
    if (task === undefined) return [];
    try {
      return await run(task, signal);
    } catch (error) {
      if (signal?.aborted !== true) {
        logger.warn('Agent: their AI could not name the jobs like the role', error);
      }
      return undefined;
    }
  };
}
