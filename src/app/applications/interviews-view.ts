import type { KeptInterview, KeptInterviews } from '../../calendars/kept-interviews';
import { logger } from '../../lib/logger';
import { live, type Live } from '../live';

/*
 * The interviews found for an application, as its page shows them, read again as a calendar's
 * read finds more or takes one away.
 */

/**
 * Each application's interviews, kept read by its id: nothing until they're first read. A read that
 * fails says so and is read again a moment later (`live`); each run of failures is logged once.
 */
export function interviewsView(
  kept: Pick<KeptInterviews, 'forRecord'>,
  retry?: number,
): (id: string) => Live<readonly KeptInterview[] | 'unread' | undefined> {
  return (id) => {
    let failing = false;
    return live<readonly KeptInterview[] | 'unread' | undefined>(
      async () => {
        try {
          const found = await kept.forRecord(id);
          failing = false;
          return found;
        } catch (error) {
          if (!failing)
            logger.error('Applications: an application’s interviews couldn’t be read', error);
          failing = true;
          throw error;
        }
      },
      undefined,
      { failed: { value: 'unread' }, ...(retry === undefined ? {} : { retry }) },
    );
  };
}
