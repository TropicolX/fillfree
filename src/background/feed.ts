/*
 * The feed's refresh in the background (SPEC 4.3): an alarm every 20 minutes, which
 * the browser keeps when it puts fillfree's service worker to sleep, and one refresh at a time.
 */

/** The alarm's name. */
export const FEED_ALARM = 'feed-refresh';

/** What the browser's alarms give the feed: Chrome's and Firefox's alike. */
export interface Alarms {
  get: (name: string) => Promise<unknown>;
  create: (name: string, info: { delayInMinutes: number; periodInMinutes: number }) => unknown;
  onAlarm: { addListener: (listener: (alarm: { name: string }) => void) => void };
}

/**
 * Starts the refresh: the alarm set once (as setting it again would put its next ring back), the
 * first a minute from now, and each ring a refresh, unless one is still under way.
 */
export async function startFeed(alarms: Alarms, run: () => Promise<unknown>): Promise<void> {
  let running: Promise<unknown> | undefined;
  alarms.onAlarm.addListener(({ name }) => {
    if (name !== FEED_ALARM || running !== undefined) return;
    running = run()
      .catch(() => undefined)
      .finally(() => {
        running = undefined;
      });
  });
  if ((await alarms.get(FEED_ALARM)) === undefined) {
    await alarms.create(FEED_ALARM, { delayInMinutes: 1, periodInMinutes: 20 });
  }
}
