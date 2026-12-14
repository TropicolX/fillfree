import type { Browser } from '../app/onboarding/pin-words';

/*
 * The asks fillfree makes for itself (SPEC 4.16), every one of them, here and nowhere else. Each
 * shows once ever, in the dashboard's rail, and unlocks nothing (DESIGN 7, "The two asks").
 */

/** Every ask fillfree can show. */
export const ASKS = ['rating'] as const;
export type Ask = (typeof ASKS)[number];

/** How many applications go out before the rating ask: a few, so they know whether it works. */
export const SENT_BEFORE_RATING = 3;

/**
 * Each browser's store listing, where it has one, for the rating ask: none yet, so the ask
 * shows in no browser.
 */
export const LISTINGS: Readonly<Partial<Record<Browser, string>>> = {};

/** Each browser's store, by its own name. */
export const STORES: Readonly<Record<Browser, string>> = {
  chrome: 'the Chrome Web Store',
  edge: 'Microsoft Edge Add-ons',
  firefox: 'Firefox Add-ons',
};
