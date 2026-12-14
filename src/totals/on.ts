import { browser } from 'wxt/browser';

/*
 * Who says whether the anonymous daily totals are on (SPEC 2.9; DESIGN 7, "Settings' Anonymous
 * totals"). In Chrome and Edge it's fillfree's own setting. In Firefox it's Firefox's permission
 * for "technical and interaction data", the one optional data collection permission fillfree's
 * manifest declares, so the person turns it on or off in fillfree's settings or in Firefox's
 * add-ons manager and both show the same thing.
 */

/** A set of Firefox's data collection permissions, as its permissions calls take and give them. */
export interface DataCollection {
  data_collection?: string[];
}

/** Firefox's permission for the totals. */
export const FIREFOX_TOTALS = {
  data_collection: ['technicalAndInteraction'],
} as const satisfies DataCollection;

/** Whether a set of permissions holds the one for the totals. */
export const holdsTotals = ({ data_collection = [] }: DataCollection): boolean =>
  data_collection.includes('technicalAndInteraction');

interface PermissionsEvent {
  addListener(listener: (permissions: DataCollection) => void): void;
  removeListener(listener: (permissions: DataCollection) => void): void;
}

/** The part of Firefox's permissions the totals use, with data collection, which its types lack. */
export interface FirefoxPermissions {
  contains(permissions: DataCollection): Promise<boolean>;
  request(permissions: DataCollection): Promise<boolean>;
  remove(permissions: DataCollection): Promise<boolean>;
  onAdded: PermissionsEvent;
  onRemoved: PermissionsEvent;
}

/**
 * Firefox's permissions, read as they're used, never as a module loads, so a script outside the
 * extension can load what imports this.
 */
export const firefoxPermissions = (): FirefoxPermissions =>
  browser.permissions as unknown as FirefoxPermissions;

/** Whether this browser's build asks Firefox whether the totals are on. */
export const asksFirefox = (build: string = import.meta.env.BROWSER): boolean =>
  build === 'firefox';
