import { browser } from 'wxt/browser';
import type { PermissionsApi } from './access';

/**
 * Whether the browser lets fillfree into every site (SPEC 2.7), where it reads a job's posting on
 * its employer's own as the job's opened. It's no leave to be on a page of one, or to fill in its
 * form: that's asked for on each (`access.ts`).
 */
export const isInEverySite = (
  permissions: Pick<PermissionsApi, 'contains'> = browser.permissions,
): Promise<boolean> => permissions.contains({ origins: ['https://*/*'] });
