import { browser } from 'wxt/browser';
import { REQUIRED_HOSTS } from './hosts';

/** The part of the browser's permissions API that site access uses. Tests pass a fake. */
export interface PermissionsApi {
  contains(permissions: { origins: string[] }): Promise<boolean>;
  request(permissions: { origins: string[] }): Promise<boolean>;
  remove(permissions: { origins: string[] }): Promise<boolean>;
  getAll(): Promise<{ origins?: string[] }>;
  onRemoved: {
    addListener(listener: (permissions: { origins?: string[] }) => void): void;
    removeListener(listener: (permissions: { origins?: string[] }) => void): void;
  };
}

/** The match pattern for every page of one site. Ports don't count: match patterns ignore them. */
export function sitePattern(url: string): string {
  const { protocol, hostname } = new URL(url);
  if (protocol !== 'https:' && protocol !== 'http:') {
    throw new Error(`fillfree only works on web pages, not ${protocol} URLs.`);
  }
  return `${protocol}//${hostname}/*`;
}

/**
 * The match pattern for a company's own site (`siteOf`): its domain and every host under it, as a
 * page of it may move from acme.com to www.acme.com, read over https alone.
 */
export const domainPattern = (domain: string): string => `https://*.${domain}/*`;

/**
 * Site access (SPEC 2.7). Check `has` before every use of a site, because the user can remove access
 * in the browser's settings at any time; when it's missing, ask again with `request`.
 *
 * Call `request` straight from a click handler in the side panel or a dashboard page, before any
 * `await`: browsers only show their prompt while handling the user's input, and Firefox stops
 * counting it as user input after the first await.
 */
export function createSiteAccess(permissions: PermissionsApi = browser.permissions) {
  const required = new Set<string>(REQUIRED_HOSTS.map((host) => host.pattern));
  return {
    has: (url: string) => permissions.contains({ origins: [sitePattern(url)] }),
    request: (url: string) => permissions.request({ origins: [sitePattern(url)] }),
    /** Whether fillfree may read a company's own site (`domainPattern`). */
    hasDomain: (domain: string) => permissions.contains({ origins: [domainPattern(domain)] }),
    /** Asks for a company's own site, straight from a press, as `request` does. */
    requestDomain: (domain: string) => permissions.request({ origins: [domainPattern(domain)] }),

    /** Calls back with the patterns whose access was removed. Returns the unsubscribe. */
    onRemoved(listener: (patterns: string[]) => void): () => void {
      const relay = ({ origins = [] }: { origins?: string[] }) => {
        if (origins.length > 0) listener(origins);
      };
      permissions.onRemoved.addListener(relay);
      return () => {
        permissions.onRemoved.removeListener(relay);
      };
    },

    /** Gives back every site the user allowed, for "Delete all my data". Required hosts stay. */
    async removeAllowedSites(): Promise<void> {
      const { origins = [] } = await permissions.getAll();
      const allowed = origins.filter((origin) => !required.has(origin));
      if (allowed.length > 0) await permissions.remove({ origins: allowed });
    },
  };
}

export type SiteAccess = ReturnType<typeof createSiteAccess>;
