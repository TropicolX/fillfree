import { browser } from 'wxt/browser';
import { QUEUE_ALARM } from '../background/queue';
import { RESUME_ALARM } from '../background/queue-allowance';
import { logger } from '../lib/logger';
import type { SiteAccess } from '../permissions/access';
import type { SecretStore } from '../secrets/secret-store';
import type { AppDb } from './db';

/** One thing "Delete all my data" removes. Features that keep data elsewhere add a step. */
export interface WipeStep {
  /** Shown to the user if this step fails, so it reads as a place: "Saved keys and sign-ins". */
  label: string;
  run: () => Promise<void>;
}

export interface WipeResult {
  /** Labels of the steps that failed. Empty means everything is gone. */
  failed: string[];
}

/**
 * Removes everything fillfree keeps (SPEC 2.5). Every step runs even when an earlier one fails, so one
 * stuck store never leaves the rest behind, and the result names what couldn't be removed.
 */
export async function deleteAllData(steps: readonly WipeStep[]): Promise<WipeResult> {
  const failed: string[] = [];
  for (const step of steps) {
    try {
      await step.run();
    } catch (error) {
      logger.error(`Delete all: "${step.label}" failed`, error);
      failed.push(step.label);
    }
  }
  return { failed };
}

/** The steps for everything stored so far. Keys and sign-ins go first, so they can't be left behind. */
export function standardWipeSteps(
  db: AppDb,
  secrets: SecretStore,
  sites: Pick<SiteAccess, 'removeAllowedSites'>,
  chatgpt: { signOut(): Promise<{ confirmed: boolean }> },
): WipeStep[] {
  return [
    {
      // Before the keys go, while its refresh token is still there to revoke at OpenAI.
      label: 'Your ChatGPT sign-in at OpenAI',
      run: async () => {
        const { confirmed } = await chatgpt.signOut();
        if (!confirmed) throw new Error('OpenAI did not confirm the sign-out.');
      },
    },
    { label: 'Saved keys and sign-ins', run: () => secrets.deleteAll() },
    { label: 'Sites you allowed fillfree on', run: () => sites.removeAllowedSites() },
    // Before what they'd wake to work on goes: the queue's minute and its reset. The refreshes of
    // the feed and the job board, the calendars' reads and the reminders' alarm stay, as a fresh
    // install has them: the background sets them only as it starts, and they read nothing that's
    // gone.
    {
      label: 'The queue’s alarms',
      run: async () => {
        await Promise.all([browser.alarms.clear(QUEUE_ALARM), browser.alarms.clear(RESUME_ALARM)]);
      },
    },
    {
      label: 'Notifications fillfree showed',
      run: async () => {
        const shown = await browser.notifications.getAll();
        await Promise.all(Object.keys(shown).map((id) => browser.notifications.clear(id)));
      },
    },
    // Keeps auto-open, so fillfree starts again on an empty database without a reload.
    { label: 'Profiles, jobs and applications', run: () => db.delete({ disableAutoOpen: false }) },
    {
      label: 'Extension storage',
      run: async () => {
        await browser.storage.local.clear();
        await browser.storage.session.clear();
      },
    },
    {
      label: 'Page storage',
      run: () => {
        if (typeof localStorage !== 'undefined') localStorage.clear();
        if (typeof sessionStorage !== 'undefined') sessionStorage.clear();
        return Promise.resolve();
      },
    },
  ];
}
