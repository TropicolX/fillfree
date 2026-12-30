import { browser } from 'wxt/browser';
import { sitePattern, type PermissionsApi } from './access';

/*
 * The pages the person pressed fillfree's icon on (SPEC 2.7), each by its tab and its site, as the
 * browser's own leave from a press is. Most pages the browser shows fillfree only for a press, so
 * that it gives a page's address says there was one. Where it lets fillfree in with none, as on the
 * sites fillfree reads postings on or where they allow every site, the press is kept here to know.
 * It's in the browser's session storage, gone when the browser closes.
 */

/** The part of the browser's session storage they're kept in. */
interface Area {
  get: (key: string) => Promise<Record<string, unknown>>;
  set: (items: Record<string, unknown>) => Promise<void>;
}

const keyOf = (tabId: number) => `iconPressedOn ${String(tabId)}`;

export function pagesPressed(
  permissions: Pick<PermissionsApi, 'contains'> = browser.permissions,
  area: Area = browser.storage.session,
) {
  return {
    /** Keeps a press of the icon on the page at this address, in place of the tab's last one. */
    keep: (tabId: number, address: string): Promise<void> =>
      area.set({ [keyOf(tabId)]: new URL(address).origin }),
    /**
     * Whether they pressed the icon on the page a tab shows, which the browser gave the address
     * of: on this site in this tab, since another page of it has the same leave.
     */
    has: async (tabId: number, address: string): Promise<boolean> => {
      if (!(await permissions.contains({ origins: [sitePattern(address)] }))) return true;
      const key = keyOf(tabId);
      return (await area.get(key))[key] === new URL(address).origin;
    },
  };
}
