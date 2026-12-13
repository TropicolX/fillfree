import { browser } from 'wxt/browser';
import { readCards } from '../app/applications/board-view';
import { dueAcross } from '../app/applications/due-steps';
import { dayOf } from '../app/applications/next-steps';
import {
  dueOn,
  nextReminderAt,
  remindedBy,
  reminderOf,
  type Opens,
  type Reminder,
} from '../app/applications/reminders';
import { logger } from '../lib/logger';
import type { JobsRepository } from '../jobs/jobs-repository';
import type { SettingsRepository } from '../storage/settings';
import type { RecordsRepository } from '../tracker/records-repository';

/*
 * The reminders of next steps due (SPEC 4.11; DESIGN 7, "Next steps, reminders and a weekly
 * goal"), sent from the background: each day's once, at 9:00, or as fillfree first wakes after
 * that on the day, the browser having been closed then; then an alarm for the next day's 9:00.
 * The day of the last is kept, so a step is reminded once, on its day, and one given today's day
 * after the day's reminder went, written just now by the person, isn't.
 */

/** The alarm's name. */
export const REMINDER_ALARM = 'next-step-reminders';

/** The start of every reminder's notification ID; the rest says what it opens. */
const NOTICE = 'fillfree-reminder-';
const LIST = `${NOTICE}next-steps`;
const ONE = `${NOTICE}application-`;

/** What the browser's alarms give the reminders: Chrome's and Firefox's alike. */
export interface ReminderAlarms {
  create: (name: string, info: { when: number }) => unknown;
  onAlarm: { addListener: (listener: (alarm: { name: string }) => void) => void };
}

export interface ReminderParts {
  settings: Pick<SettingsRepository, 'get' | 'set'>;
  records: Pick<RecordsRepository, 'list'>;
  jobs: Pick<JobsRepository, 'get'>;
  notify: (reminder: Reminder) => Promise<void>;
  now?: () => number;
}

/**
 * Sends the day's reminder if it's due and hasn't gone: the day is kept as reminded before it's
 * sent, so a failure to keep it sends nothing rather than sending it again at the next wake.
 * Turned off, the day is kept all the same, so turning them on later that day sends nothing.
 */
export async function remindIfDue({
  settings,
  records,
  jobs,
  notify,
  now = Date.now,
}: ReminderParts): Promise<void> {
  const at = now();
  if (!remindedBy(at)) return;
  const today = dayOf(at);
  const [on, last] = await Promise.all([settings.get('remindersOn'), settings.get('remindedOn')]);
  if (last === today) return;
  let reminder: Reminder | undefined;
  if (on) {
    try {
      reminder = reminderOf(dueOn(dueAcross(await readCards(records, jobs)), at));
    } catch (error) {
      // Left as not reminded, for the next wake to try again.
      logger.warn('Reminders: the next steps due today couldn’t be read', error);
      return;
    }
  }
  try {
    await settings.set('remindedOn', today);
  } catch (error) {
    logger.warn('Reminders: the day’s reminder wasn’t kept as sent, so it wasn’t sent', error);
    return;
  }
  if (reminder === undefined) return;
  try {
    await notify(reminder);
  } catch (error) {
    logger.warn('Reminders: the day’s notification wasn’t shown', error);
  }
}

/**
 * Starts the reminders as the background starts: the day's checked now and at each ring, one
 * check at a time, and the alarm set again after each for the next day's 9:00.
 */
export function startReminders(alarms: ReminderAlarms, parts: ReminderParts): void {
  const { now = Date.now } = parts;
  let checking = Promise.resolve();
  const check = () => {
    checking = checking
      .then(() => remindIfDue(parts))
      .catch((error: unknown) => {
        logger.warn('Reminders: the day’s check failed', error);
      })
      .then(() => {
        alarms.create(REMINDER_ALARM, { when: nextReminderAt(now()) });
      });
  };
  alarms.onAlarm.addListener(({ name }) => {
    if (name === REMINDER_ALARM) check();
  });
  check();
}

/** The notification's ID for where a reminder opens. */
export const reminderId = (opens: Opens): string =>
  opens === 'next-steps' ? `${LIST}-${crypto.randomUUID()}` : `${ONE}${opens.application}`;

/** Shows a reminder as the browser's notification, with the manifest's own icon. */
export async function notifyReminder(reminder: Reminder): Promise<void> {
  await browser.notifications.create(reminderId(reminder.opens), {
    type: 'basic',
    iconUrl: browser.runtime.getManifest().icons?.['128'] ?? '',
    title: reminder.title,
    message: reminder.message,
  });
}

/**
 * Where a reminder's notification opens, by its ID: the dashboard's address after its file name,
 * as its router writes it (written here, as the router brings React with it). Several steps open
 * the Applications page at "Next steps" (`?focus=next-steps`). Nothing for another's.
 */
export function reminderOpens(id: string): string | undefined {
  if (id.startsWith(ONE)) return `#/applications/${encodeURIComponent(id.slice(ONE.length))}`;
  if (id.startsWith(LIST)) return '?focus=next-steps#/applications';
  return undefined;
}

/**
 * Opens the dashboard where a reminder's notification says, pressed. Registered as the
 * background starts, so a press wakes it.
 */
export function openReminderOnClick(): void {
  browser.notifications.onClicked.addListener((id) => {
    const href = reminderOpens(id);
    if (href === undefined) return;
    void browser.tabs.create({ url: `${browser.runtime.getURL('/dashboard.html')}${href}` });
    void browser.notifications.clear(id);
  });
}
