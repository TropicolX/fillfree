import { useSyncExternalStore } from 'react';

/** The dashboard's pages, in the rail's order (DESIGN.md section 7). */
export const ROUTES = [
  'jobs',
  'applications',
  'interviews',
  'profiles',
  'stories',
  'documents',
  'settings',
] as const;

export type Route = (typeof ROUTES)[number];

/** An address's parts after the "#/": "#/stories/abc" is ["stories", "abc"]. */
const partsOf = (hash: string): string[] => hash.replace(/^#\/?/, '').split('/');

/** The page an address names ("#/applications", "#/stories/abc"), else the jobs page. */
export function routeOf(hash: string): Route {
  const [name] = partsOf(hash);
  return ROUTES.find((route) => route === name) ?? 'jobs';
}

/**
 * What's open on the page, as its address names it after the page's own name: a story on the
 * Stories page ("#/stories/abc"), so back and bookmarks work for it too. Nothing where the address
 * names nothing more, or names it in a way that can't be read.
 */
export function openOf(hash: string): string | undefined {
  const [, open] = partsOf(hash);
  if (open === undefined || open === '') return undefined;
  try {
    return decodeURIComponent(open);
  } catch {
    return undefined;
  }
}

export const hrefOf = (route: Route, open?: string): string =>
  open === undefined ? `#/${route}` : `#/${route}/${encodeURIComponent(open)}`;

function subscribe(onChange: () => void): () => void {
  addEventListener('hashchange', onChange);
  return () => {
    removeEventListener('hashchange', onChange);
  };
}

/** The page on screen, following the address, so the back button and bookmarks work. */
export function useRoute(): Route {
  return useSyncExternalStore(subscribe, () => routeOf(location.hash));
}

/** What's open on the page on screen (`openOf`), following the address. */
export function useOpen(): string | undefined {
  return useSyncExternalStore(subscribe, () => openOf(location.hash));
}
