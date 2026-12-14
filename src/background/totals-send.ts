import { type Alarms, startRepeating } from './repeating';

/*
 * Sending the day's totals in the background (SPEC 2.9): a check every hour, the first a minute
 * from when the background starts, that sends once there's a day before today to send. Chrome
 * may clear alarms when the browser restarts, so it's the days kept that say a send is due, not
 * an alarm a day long.
 */

/** The alarm's name. */
export const TOTALS_ALARM = 'totals-send';

/** Starts the checks. */
export function startTotalsSend(alarms: Alarms, run: () => Promise<unknown>): Promise<void> {
  return startRepeating(alarms, TOTALS_ALARM, { delayInMinutes: 1, periodInMinutes: 60 }, run);
}
