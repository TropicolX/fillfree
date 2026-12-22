import { logger } from '../lib/logger';
import type { Settings } from '../storage/settings';
import { dayOf } from './applications/next-steps';

/*
 * The dashboard's visits, by the day (DESIGN 7, "What changed since the last visit, on Jobs"):
 * what came by itself is counted from when the dashboard was last open on an earlier day, and
 * from the same moment all day, so a reload doesn't clear it.
 */

type Visits = NonNullable<Settings['dashboardVisits']>;

/** Where the visits are kept: the settings, as `SettingsRepository` keeps them. */
export interface VisitsKept {
  get: (key: 'dashboardVisits') => Promise<Settings['dashboardVisits']>;
  set: (key: 'dashboardVisits', value: Settings['dashboardVisits']) => Promise<unknown>;
}

/**
 * The visits once the dashboard is open at `now`: the same day as the latest keeps what's counted
 * from; a later day counts from when it was last open; none is counted from on a first visit.
 */
export function visitedAt(kept: Visits | null, now: number): Visits {
  const on = dayOf(now);
  if (kept === null) return { on, last: now };
  if (kept.on === on) return { ...kept, last: Math.max(kept.last, now) };
  return { on, last: now, since: kept.last };
}

/** Keeps the dashboard open at `now`, and gives when what came is counted from; none at first. */
export async function keepVisit(
  settings: VisitsKept,
  now: number = Date.now(),
): Promise<number | undefined> {
  const visits = visitedAt(await settings.get('dashboardVisits'), now);
  await settings.set('dashboardVisits', visits);
  return visits.since;
}

/** The page the visits are of: whether it's seen, and word when that changes. */
export interface VisitedPage {
  readonly visibilityState: string;
  addEventListener: (type: 'visibilitychange', listener: () => void) => void;
}

/**
 * Keeps this visit as the dashboard opens, and again each time it's hidden, so the next day counts
 * from when it was last seen; gives what came is counted from. One that can't be kept is logged.
 */
export function keepVisits(
  settings: VisitsKept,
  page: VisitedPage,
  now: () => number = Date.now,
): Promise<number | undefined> {
  const keep = () =>
    keepVisit(settings, now()).catch((error: unknown) => {
      logger.warn('Dashboard: this visit couldn’t be kept', error);
      return undefined;
    });
  page.addEventListener('visibilitychange', () => {
    if (page.visibilityState === 'hidden') void keep();
  });
  return keep();
}
