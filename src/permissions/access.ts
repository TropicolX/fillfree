import { browser } from 'wxt/browser';
import { logger } from '../lib/logger';
import { allowedSites, type AllowedSites } from './allowed-sites';
import { covers, isOnlyRead, REQUIRED_HOSTS } from './hosts';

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
 *
 * A browser can let fillfree into every site at once, and it comes let into a few only to read
 * postings (`isOnlyRead`). That's no yes to filling in a form on each, to its AI going there or to
 * reading a company's site for an answer, so a site is had only where it's let in there by itself, or
 * where the person said yes to it here.
 */
export function createSiteAccess(
  permissions: PermissionsApi = browser.permissions,
  allowed: AllowedSites = allowedSites(),
) {
  const required = new Set<string>(REQUIRED_HOSTS.map((host) => host.pattern));

  /** Whether fillfree is let in at a pattern, by a leave that is for it (`isFor`). */
  const isIn = async (pattern: string, isFor: (leave: string) => boolean): Promise<boolean> => {
    if (!(await permissions.contains({ origins: [pattern] }))) return false;
    const { origins = [] } = await permissions.getAll();
    const leaves = [...origins.filter((origin) => !isOnlyRead(origin)), ...(await allowed.all())];
    return leaves.some(isFor);
  };
  /** Asks for a pattern: where the browser lets fillfree in there already, it says yes unseen. */
  const ask = async (pattern: string): Promise<boolean> => {
    const isAllowed = await permissions.request({ origins: [pattern] });
    if (isAllowed) {
      await allowed.add(pattern).catch((error: unknown) => {
        logger.warn('Site access: a site they allowed wasn’t kept', error);
      });
    }
    return isAllowed;
  };

  return {
    has: async (url: string): Promise<boolean> =>
      // A yes to a system's own domain, as one that's hiring, is none to its customers' sites there.
      isIn(sitePattern(url), (leave) => !isOnlyRead(leave) && covers(leave, new URL(url))),
    request: async (url: string): Promise<boolean> => ask(sitePattern(url)),
    /** Whether fillfree may read a company's own site (`domainPattern`). */
    hasDomain: (domain: string) =>
      isIn(domainPattern(domain), (leave) => leave === domainPattern(domain)),
    /** Asks for a company's own site, straight from a press, as `request` does. */
    requestDomain: (domain: string) => ask(domainPattern(domain)),

    /**
     * Forgets a site they allowed as the browser takes it back, by itself or with every other, so
     * it's asked for again even where they later let fillfree into every site.
     */
    forgetRemoved(): void {
      const forget = async (removed: readonly string[]) => {
        const kept = await allowed.all();
        const isIn = await Promise.all(
          kept.map((site) => permissions.contains({ origins: [site] })),
        );
        await allowed.remove([...removed, ...kept.filter((_, at) => isIn[at] === false)]);
      };
      permissions.onRemoved.addListener(({ origins = [] }) => {
        forget(origins).catch((error: unknown) => {
          logger.warn('Site access: a site taken back is still kept as allowed', error);
        });
      });
    },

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
      await allowed.clear();
      const { origins = [] } = await permissions.getAll();
      const since = origins.filter((origin) => !required.has(origin));
      if (since.length > 0) await permissions.remove({ origins: since });
    },
  };
}

export type SiteAccess = ReturnType<typeof createSiteAccess>;
