/*
 * Work the background repeats on an alarm, which the browser keeps when it puts fillfree's service
 * worker to sleep: the feed's refresh, the calendars' reads and the totals' send.
 */

/** What the browser's alarms give it: Chrome's and Firefox's alike. */
export interface Alarms {
  get: (name: string) => Promise<unknown>;
  create: (name: string, info: Every) => unknown;
  onAlarm: { addListener: (listener: (alarm: { name: string }) => void) => void };
}

/** When it first rings, and how often after. */
export interface Every {
  delayInMinutes: number;
  periodInMinutes: number;
}

/**
 * Starts it: the alarm set once (as setting it again would put its next ring back), and each
 * ring a run, unless one is still under way.
 */
export async function startRepeating(
  alarms: Alarms,
  name: string,
  every: Every,
  run: () => Promise<unknown>,
): Promise<void> {
  let running: Promise<unknown> | undefined;
  alarms.onAlarm.addListener((alarm) => {
    if (alarm.name !== name || running !== undefined) return;
    running = run()
      .catch(() => undefined)
      .finally(() => {
        running = undefined;
      });
  });
  if ((await alarms.get(name)) === undefined) await alarms.create(name, every);
}
