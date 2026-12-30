import { browser } from 'wxt/browser';
import type { PermissionsApi } from './access';

/*
 * The browser's one leave for every site (SPEC 2.7), with which fillfree reads a job's posting on
 * its employer's own as the job's opened. Each employer has a site of its own, so asking for them
 * one by one would be a question a job. It's no leave to be on a page of one, or to fill in its
 * form: that's still asked for on each (`access.ts`).
 */

/** The leave itself, as a match pattern: one of those the manifest lists as optional. */
export const EVERY_SITE = 'https://*/*';

/** Whether the browser lets fillfree into every site. */
export const isInEverySite = (
  permissions: Pick<PermissionsApi, 'contains'> = browser.permissions,
): Promise<boolean> => permissions.contains({ origins: [EVERY_SITE] });

/** Asks the browser for it, straight from a press and before any `await`, as it asks only then. */
export const askForEverySite = (
  permissions: Pick<PermissionsApi, 'request'> = browser.permissions,
): Promise<boolean> => permissions.request({ origins: [EVERY_SITE] });
