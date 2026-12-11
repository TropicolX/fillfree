import type { Driving } from '../agent/driver';
import type { Task } from '../ai/run-task';
import { logger } from '../lib/logger';
import type { Profile } from '../profiles/profile';
import { picksTask, type Picked } from '../writing/picks';

/*
 * A queued run's picks: the closed questions on its page that the person's resume answers, picked
 * on their AI in one request a page (`picksTask`), for code to fill before the model's turn. A
 * question it leaves is the person's. Where their AI couldn't be asked, or there's no resume to
 * pick from, nothing comes back, and the model has the questions, as without it.
 */

/** What a run's picks come from, read afresh as a page asks. */
export interface RunPicking {
  /** The profile in use: the resume the picks come from. */
  profile: () => Promise<Profile | undefined>;
  /** The job's title, as the queue has it. */
  job: string;
  /** The request on their AI, let go with `signal`. */
  run: (task: Task<Picked[]>, signal?: AbortSignal) => Promise<Picked[]>;
  /** Now, so the resume's "to now" can be counted. */
  now?: () => number;
}

/**
 * The run's picks: given a page's closed questions, their AI's choices for each the resume
 * answers, checked in code. A failure is logged with its cause, as the run goes on without.
 */
export function runPicks({
  profile,
  job,
  run,
  now = Date.now,
}: RunPicking): NonNullable<Driving['picks']> {
  return async (closed, _address, signal) => {
    const resume = await profile().catch(() => undefined);
    if (resume === undefined) return undefined;
    const task = picksTask(closed, { profile: resume, job, now: now() });
    // Every question one only the person tells: none is asked, and all are theirs.
    if (task === undefined) return [];
    try {
      return await run(task, signal);
    } catch (error) {
      if (signal?.aborted !== true) logger.warn('Queue: their AI could not pick answers', error);
      return undefined;
    }
  };
}
