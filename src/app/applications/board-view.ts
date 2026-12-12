import type { JobsRepository } from '../../jobs/jobs-repository';
import { logger } from '../../lib/logger';
import { ApplicationRecord } from '../../tracker/record';
import type { RecordsRepository } from '../../tracker/records-repository';
import { live, type Live } from '../live';
import { type Card, cardOf } from './board';

/*
 * The tracker's board as the Applications page shows it: every application kept, each as its
 * card, read again as the agent and the side panel keep them.
 */

/** The board's cards, kept read: nothing until they're first read, "unread" where they can't be. */
export function boardView(
  records: Pick<RecordsRepository, 'list'>,
  jobs: Pick<JobsRepository, 'get'>,
): Live<readonly Card[] | 'unread' | undefined> {
  return live<readonly Card[] | 'unread' | undefined>(async () => {
    try {
      // One that can't be read is left out, as the rest can still be shown.
      const read = (await records.list()).flatMap((row) => {
        const parsed = ApplicationRecord.safeParse(row);
        return parsed.success ? [parsed.data] : [];
      });
      return await Promise.all(
        read.map(async (record) =>
          cardOf(record, record.jobId === undefined ? undefined : await jobs.get(record.jobId)),
        ),
      );
    } catch (error) {
      logger.error('Applications: the tracker’s records couldn’t be read', error);
      return 'unread';
    }
  }, undefined);
}
