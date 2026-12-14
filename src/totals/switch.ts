import { logger } from '../lib/logger';
import type { AppDb } from '../storage/db';
import { SettingsRepository } from '../storage/settings';
import {
  asksFirefox,
  type DataCollection,
  FIREFOX_TOTALS,
  type FirefoxPermissions,
  firefoxPermissions,
  holdsTotals,
} from './on';
import { Totals } from './totals';

/*
 * Settings' switch for the anonymous daily totals (SPEC 2.9; DESIGN 7, "Settings' Anonymous
 * totals"): fillfree's own setting in Chrome and Edge, and Firefox's permission in Firefox.
 */

export interface TotalsSwitch {
  /** Whether the totals are on. */
  read: () => Promise<boolean>;
  /**
   * Turns them on, or off, deleting what's counted and not sent, and gives whether they're on
   * after it, as Firefox may be asked and refused.
   */
  keep: (on: boolean) => Promise<boolean>;
  /** Calls `changed` as they're turned on or off from outside fillfree, until the stop it gives. */
  watch?: (changed: (on: boolean) => void) => () => void;
}

export interface TotalsSwitchOptions {
  /** The browser fillfree was built for; its own build's where it isn't said. */
  build?: string;
  permissions?: () => FirefoxPermissions;
}

export function totalsSwitch(
  db: AppDb,
  { build, permissions = firefoxPermissions }: TotalsSwitchOptions = {},
): TotalsSwitch {
  const totals = new Totals(db, { build });
  if (!asksFirefox(build)) {
    return {
      read: () => new SettingsRepository(db).get('totalsOn'),
      keep: async (on) => {
        await totals.turn(on);
        return on;
      },
    };
  }
  return {
    read: () => permissions().contains(FIREFOX_TOTALS),
    // Firefox asks only during a press, so the request goes out before anything is awaited.
    keep: async (on) => {
      if (on) return permissions().request(FIREFOX_TOTALS);
      await permissions().remove(FIREFOX_TOTALS);
      await totals.forgetUnsent();
      return false;
    },
    watch: (changed) => {
      const { onAdded, onRemoved } = permissions();
      const added = (permission: DataCollection) => {
        if (holdsTotals(permission)) changed(true);
      };
      const removed = (permission: DataCollection) => {
        if (holdsTotals(permission)) changed(false);
      };
      onAdded.addListener(added);
      onRemoved.addListener(removed);
      return () => {
        onAdded.removeListener(added);
        onRemoved.removeListener(removed);
      };
    },
  };
}

/**
 * In Firefox, deletes what's counted and not sent as its permission for the totals goes, whether
 * from settings or from Firefox's add-ons manager. Listened for from the background, which
 * Firefox wakes for it.
 */
export function forgetAsFirefoxRemoves(totals: Totals, permissions: FirefoxPermissions): void {
  permissions.onRemoved.addListener((removed) => {
    if (!holdsTotals(removed)) return;
    totals.forgetUnsent().catch((error: unknown) => {
      logger.error(
        'Totals: what wasn’t sent couldn’t be deleted as Firefox’s permission went',
        error,
      );
    });
  });
}
