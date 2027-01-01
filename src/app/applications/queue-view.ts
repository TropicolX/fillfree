import type { JobsRepository } from '../../jobs/jobs-repository';
import type { QueueItem } from '../../queue/item';
import type { QueueRepository } from '../../queue/queue-repository';
import type { Answered, ApplicationRecord } from '../../tracker/record';
import type { RecordsRepository } from '../../tracker/records-repository';
import { live, type Live } from '../live';
import { isReady } from './queue-words';

/*
 * The agent's queue as the Applications page shows it (SPEC 4.9): every application,
 * the first added first, each with its job's company where it came from the feed, and one ready
 * to submit with the files and answers its form held (SPEC 2.4's "Reviewing many at once"), read
 * again as the background works through them.
 */

/** A queued application, with its job's company where the feed has the job. */
export interface Lined {
  item: QueueItem;
  company?: string;
  /** What its form held when it stopped, from its record, where it's ready to submit. */
  answers?: readonly Answered[];
  /** The files its form held then, the resume and the cover letter, as its record names them. */
  documents?: ApplicationRecord['documents'];
}

/** The queue, kept read: nothing until it's first read, and "unread" while it can't be. */
export function queueView(
  queue: Pick<QueueRepository, 'all'>,
  jobs: Pick<JobsRepository, 'get'>,
  records: Pick<RecordsRepository, 'at'>,
): Live<readonly Lined[] | 'unread' | undefined> {
  return live<readonly Lined[] | 'unread' | undefined>(
    async () => {
      const items = await queue.all();
      return Promise.all(
        items.map(async (item): Promise<Lined> => {
          const [job, record] = await Promise.all([
            item.jobId === undefined ? undefined : jobs.get(item.jobId),
            isReady(item) ? records.at(item.address) : undefined,
          ]);
          return {
            item,
            ...(job === undefined ? {} : { company: job.company }),
            ...(record === undefined
              ? {}
              : { answers: record.answers, documents: record.documents }),
          };
        }),
      );
    },
    undefined,
    { failed: { value: 'unread' } },
  );
}
