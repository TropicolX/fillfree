import type { Job } from '../../jobs/job';
import type { JobsRepository } from '../../jobs/jobs-repository';
import { logger } from '../../lib/logger';
import { ApplicationRecord } from '../../tracker/record';
import type { RecordsRepository } from '../../tracker/records-repository';
import { live, type Live } from '../live';

/*
 * An application as its page on the Applications page shows it: its record, and the job it's for
 * where the feed has it, read again as the agent, the side panel and the board change them.
 */

/** An application open on its page, and the job it's for where the feed has it. */
export interface Opened {
  record: ApplicationRecord;
  job?: Job;
}

/**
 * What an application's page shows: the application; "gone" where there's none at its address;
 * "unread" where it can't be read; nothing until it's first read.
 */
export type Reading = Opened | 'gone' | 'unread' | undefined;

/**
 * Each application's page, kept read by its id. A read that fails is read again a moment later
 * (`live`), so the page comes back once the database does; a record that's there but can't be
 * read stays unread until it changes. Each run of failures is logged once.
 */
export function applicationView(
  records: Pick<RecordsRepository, 'get'>,
  jobs: Pick<JobsRepository, 'get'>,
  retry?: number,
): (id: string) => Live<Reading> {
  return (id) => {
    let failing = false;
    const failed = (error: unknown) => {
      if (!failing) logger.error('Applications: an application couldn’t be read', error);
      failing = true;
    };
    return live<Reading>(
      async () => {
        try {
          const row = await records.get(id);
          if (row === undefined) {
            failing = false;
            return 'gone';
          }
          const parsed = ApplicationRecord.safeParse(row);
          if (!parsed.success) {
            failed(parsed.error);
            return 'unread';
          }
          const record = parsed.data;
          const job = record.jobId === undefined ? undefined : await jobs.get(record.jobId);
          failing = false;
          return job === undefined ? { record } : { record, job };
        } catch (error) {
          failed(error);
          throw error;
        }
      },
      undefined,
      { failed: { value: 'unread' }, ...(retry === undefined ? {} : { retry }) },
    );
  };
}
