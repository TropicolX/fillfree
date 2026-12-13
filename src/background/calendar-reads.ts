import { type Alarms, startRepeating } from './repeating';

/*
 * The calendars' reads in the background (SPEC 4.12; DESIGN 7, "Interviews"): an alarm every
 * hour, the first a minute from when the background starts, and one read of them at a time.
 */

/** The alarm's name. */
export const CALENDARS_ALARM = 'calendars-read';

/** Starts the reads. */
export function startCalendarReads(alarms: Alarms, read: () => Promise<unknown>): Promise<void> {
  return startRepeating(alarms, CALENDARS_ALARM, { delayInMinutes: 1, periodInMinutes: 60 }, read);
}
