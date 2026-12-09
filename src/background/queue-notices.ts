import { browser } from 'wxt/browser';
import { doneNotice } from '../app/applications/queue-notices';
import type { Notice } from '../app/panel/agent-notice';
import type { QueueRepository } from '../queue/queue-repository';
import type { SettingsRepository } from '../storage/settings';

/*
 * The queue's notifications (SPEC 4.9), sent from the background, where the queue
 * runs: each told apart by the start of its ID, so a click on one opens the Applications page,
 * where the person can do what it says.
 */

const QUEUE = 'fillfree-queue-';

/** Sends one of the queue's notifications, with the manifest's own icon. */
export function notifyQueue(notice: Notice): void {
  void browser.notifications
    .create(`${QUEUE}${crypto.randomUUID()}`, {
      type: 'basic',
      iconUrl: browser.runtime.getManifest().icons?.['128'] ?? '',
      title: notice.title,
      message: notice.message,
    })
    .catch(() => undefined);
}

/**
 * Opens the Applications page at a click on one of the queue's notifications. Registered as the
 * background starts, so a click wakes it.
 */
export function openQueueOnClick(): void {
  browser.notifications.onClicked.addListener((id) => {
    if (!id.startsWith(QUEUE)) return;
    void browser.tabs.create({ url: `${browser.runtime.getURL('/dashboard.html')}#/applications` });
    void browser.notifications.clear(id);
  });
}

/**
 * Sums the queue up once it's done (SPEC 4.9): what it worked on since the person's Start or the
 * last summing up, whichever came later, told once. Then counts from now, so an application
 * carried on after this, and the queue done again, isn't counted twice.
 */
export async function sumUp(
  settings: Pick<SettingsRepository, 'get' | 'set'>,
  queue: Pick<QueueRepository, 'all'>,
  notify: (notice: Notice) => void,
  now: () => number = Date.now,
): Promise<void> {
  const [since, rows] = await Promise.all([settings.get('queueCountsFrom'), queue.all()]);
  const at = now();
  const notice = doneNotice(
    rows.filter(({ state, updatedAt }) => state !== 'waiting' && updatedAt >= since),
  );
  if (notice !== undefined) notify(notice);
  await settings.set('queueCountsFrom', at);
}
