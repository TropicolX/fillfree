import type { SettingsRepository } from '../storage/settings';

/*
 * The queue while every free allowance is used up (SPEC 4.9's "Running out"), as the
 * background gives it to the runner: when the first comes back, the hold kept while the background
 * sleeps, and an alarm for that time, which looks at the queue then.
 */

/** The alarm that ends the queue's hold. */
export const RESUME_ALARM = 'fillfree-queue-resume';

/**
 * When the first used-up free allowance comes back, from the used-up record; nothing
 * where none is used up now.
 */
export async function allowanceBack(
  settings: Pick<SettingsRepository, 'get'>,
  now = Date.now(),
): Promise<number | undefined> {
  const backs = Object.values(await settings.get('aiSpent')).filter((at) => at > now);
  return backs.length === 0 ? undefined : Math.min(...backs);
}

/** Till when the queue is held, kept in settings so a background woken from sleep holds too. */
export const queueHold = (settings: Pick<SettingsRepository, 'get' | 'set'>) => ({
  until: () => settings.get('queueHeldUntil'),
  set: (until: number) => settings.set('queueHeldUntil', until),
});

/** What the browser's alarms give the hold: Chrome's and Firefox's alike. */
export interface ResumeAlarms {
  create: (name: string, info: { when: number }) => unknown;
  onAlarm: { addListener: (listener: (alarm: { name: string }) => void) => void };
}

/**
 * The alarm for when the queue's hold ends: it looks at the queue then (`tick`), which carries
 * on. Registered as the background starts, so the alarm wakes it. Gives the way to set it.
 */
export function resumeAlarm(
  alarms: ResumeAlarms,
  tick: () => Promise<unknown>,
): (until: number) => void {
  alarms.onAlarm.addListener(({ name }) => {
    if (name === RESUME_ALARM) void tick();
  });
  return (until) => {
    void alarms.create(RESUME_ALARM, { when: until });
  };
}
