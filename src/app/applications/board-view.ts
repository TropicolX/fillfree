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

/**
 * Every application kept, each as its card, by its job where the feed has it. One that can't be
 * read is left out, as the rest can still be shown.
 */
export async function readCards(
  records: Pick<RecordsRepository, 'list'>,
  jobs: Pick<JobsRepository, 'get'>,
): Promise<Card[]> {
  const read = (await records.list()).flatMap((row) => {
    const parsed = ApplicationRecord.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
  return Promise.all(
    read.map(async (record) =>
      cardOf(record, record.jobId === undefined ? undefined : await jobs.get(record.jobId)),
    ),
  );
}

/**
 * The board's cards, kept read: nothing until they're first read, "unread" while they can't be
 * before then. A failed read is read again a moment later (`live`), so the board comes back once
 * the database does; each run of failures is logged once.
 */
export function boardView(
  records: Pick<RecordsRepository, 'list'>,
  jobs: Pick<JobsRepository, 'get'>,
  retry?: number,
): Live<readonly Card[] | 'unread' | undefined> {
  let failing = false;
  return live<readonly Card[] | 'unread' | undefined>(
    async () => {
      try {
        const cards = await readCards(records, jobs);
        failing = false;
        return cards;
      } catch (error) {
        if (!failing) logger.error('Applications: the tracker’s records couldn’t be read', error);
        failing = true;
        throw error;
      }
    },
    undefined,
    { failed: { value: 'unread' }, ...(retry === undefined ? {} : { retry }) },
  );
}
