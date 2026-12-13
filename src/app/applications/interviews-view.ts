import type { KeptInterview, KeptInterviews } from '../../calendars/kept-interviews';
import { logger } from '../../lib/logger';
import { live, type Live } from '../live';

/*
 * The interviews found for an application, as its page shows them, read again as a calendar's
 * read finds more or takes one away.
 */

/**
 * Each application's interviews, kept read by its id. A read that fails shows none and is read
 * again a moment later (`live`); each run of failures is logged once.
 */
export function interviewsView(
  kept: Pick<KeptInterviews, 'forRecord'>,
  retry?: number,
): (id: string) => Live<readonly KeptInterview[]> {
  return (id) => {
    let failing = false;
    return live<readonly KeptInterview[]>(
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
      [],
      retry === undefined ? {} : { retry },
    );
  };
}
