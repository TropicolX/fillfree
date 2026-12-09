import { mayStart } from '../agent/policy';

/*
 * What may go in the agent's queue (SPEC 4.9). LinkedIn's jobs stay hands-on
 * (SPEC 2.4): the agent never works there, so none is queued.
 */

/** Why a job can't be queued, as the queue's screens say it. */
const ON_LINKEDIN =
  "LinkedIn jobs can't be queued. They stay hands-on: open the job and fill it from the side panel.";

/** Whether a job's application page can go in the queue, and why not where it can't. */
export function queueable(address: string): { ok: true } | { ok: false; why: string } {
  return mayStart(address).ok ? { ok: true } : { ok: false, why: ON_LINKEDIN };
}

/** A job that can't be queued was in a batch: none of the batch is added. */
export class NotQueueable extends Error {
  override name = 'NotQueueable';
  constructor(
    readonly address: string,
    why: string,
  ) {
    super(why);
  }
}
