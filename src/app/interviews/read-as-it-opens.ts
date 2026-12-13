import type { CalendarReads } from '../../calendars/calendars';
import { logger } from '../../lib/logger';

/*
 * The Interviews page reads their calendars as it opens (DESIGN 7, "Interviews"), each whose last
 * read is over ten minutes old, so an interview booked since the hour's read is there. What it
 * finds shows as it's kept: the page reads the kept interviews live.
 */

/** How old a calendar's last read is before the page reads it again. */
export const READ_WITHIN = 10 * 60 * 1000;

/**
 * Reads each calendar not read in the last ten minutes, once at a time: asked again while it
 * reads (the page opened twice), it reads no more. A read that fails is logged.
 */
export function readAsItOpens(reads: CalendarReads): () => void {
  let reading: Promise<void> | undefined;
  return () => {
    reading ??= reads
      .readEach(READ_WITHIN)
      .catch((error: unknown) => {
        logger.warn('Interviews: the calendars couldn’t be read as the page opened', error);
      })
      .finally(() => {
        reading = undefined;
      });
  };
}
