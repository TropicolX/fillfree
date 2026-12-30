import { useEffect, useSyncExternalStore } from 'react';

/** The pages in the dashboard's rail, in its order (DESIGN.md section 7). */
export const RAIL = [
  'jobs',
  'applications',
  'interviews',
  'profiles',
  'stories',
  'documents',
  'settings',
] as const;

/** Every page: the rail's, and the report, opened from Settings and from beside an error. */
export const ROUTES = [...RAIL, 'report'] as const;

export type Route = (typeof ROUTES)[number];

/**
 * An address's parts after the "#/" and before its query: "#/stories/abc" is ["stories", "abc"],
 * and "#/report?code=E104" is ["report"].
 */
const partsOf = (hash: string): string[] =>
  hash.replace(/^#\/?/u, '').replace(/\?.*$/su, '').split('/');

/** What an address asks of its page after the "?": "#/report?code=E104" asks a code. */
export const queryOf = (hash: string): URLSearchParams =>
  new URLSearchParams(/\?(.*)$/su.exec(hash)?.[1] ?? '');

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

/**
 * What an address names of what it opens: "#/documents/abc/letter" names job "abc"'s letter on the
 * Documents page. Nothing where it names nothing more.
 */
export function partOf(hash: string): string | undefined {
  const [, open, part] = partsOf(hash);
  return open === undefined || open === '' || part === undefined || part === '' ? undefined : part;
}

export const hrefOf = (route: Route, open?: string, part?: string): string =>
  open === undefined
    ? `#/${route}`
    : `#/${route}/${encodeURIComponent(open)}${part === undefined ? '' : `/${part}`}`;

/** Settings' parts, one shown at a time, in the order of its tiles (DESIGN 7, "Settings in parts"). */
export const SETTINGS_PARTS = ['ai', 'applying', 'jobs', 'privacy', 'look'] as const;

export type SettingsPart = (typeof SETTINGS_PARTS)[number];

/**
 * The address of a part of Settings, the first at Settings' own, opened at one of its sections
 * where `focus` names it.
 */
export const settingsAt = (
  part: SettingsPart,
  focus?: 'feed' | 'calendars' | 'startup-jobs',
): string =>
  `${part === SETTINGS_PARTS[0] ? hrefOf('settings') : hrefOf('settings', part)}${
    focus === undefined ? '' : `?focus=${focus}`
  }`;

/** The part of Settings an address opens (`openOf`): the first where it names none there is. */
export const settingsPartOf = (open: string | undefined): SettingsPart =>
  SETTINGS_PARTS.find((part) => part === open) ?? SETTINGS_PARTS[0];

/** Settings, opened at its "Job feed": where the boards the Jobs page reads are picked. */
export const CHANGE_FEED = settingsAt('jobs', 'feed');

/** Settings, opened where a key for Startup Jobs is pasted. */
export const ADD_STARTUP_JOBS_KEY = settingsAt('jobs', 'startup-jobs');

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

/** What each page does as its own link in the rail is pressed. */
const pressed = new Map<Route, Set<() => void>>();

/** Tells a page, where it's on screen, that its link was pressed: its address may be the same. */
export function sayPressed(route: Route): void {
  for (const run of pressed.get(route) ?? []) run();
}

/** Runs something as a page's own link in the rail is pressed while it's on screen. */
export function usePressed(route: Route, run: () => void): void {
  useEffect(() => {
    const runs = pressed.get(route) ?? new Set();
    pressed.set(route, runs.add(run));
    return () => {
      runs.delete(run);
    };
  }, [route, run]);
}

/** What's open on the page on screen (`openOf`), following the address. */
export function useOpen(): string | undefined {
  return useSyncExternalStore(subscribe, () => openOf(location.hash));
}

/** What the address names of what the page opens (`partOf`), following the address. */
export function usePart(): string | undefined {
  return useSyncExternalStore(subscribe, () => partOf(location.hash));
}

/** What the address asks of the page on screen (`queryOf`), as text, following the address. */
export function useQuery(): string {
  return useSyncExternalStore(subscribe, () => queryOf(location.hash).toString());
}
