/*
 * Where the extensions menu is, and what pins fillfree in it (SPEC 4.1, step 6), in each
 * browser's own words: the names Chrome, Edge and Firefox give their extensions button and the
 * control beside each extension, as their own help says (Chrome Help, "Install and manage
 * extensions"; Microsoft's Edge extension docs, "Show in toolbar"; Mozilla Support, "Manage your
 * extensions using the extensions button in the toolbar").
 */

/** A browser whose menus fillfree names. */
export type Browser = 'chrome' | 'edge' | 'firefox';

/** The brands a Chromium browser gives of itself. */
type Brands = readonly { brand: string }[];

const brandsHere = (): Brands =>
  (navigator as Navigator & { userAgentData?: { brands?: Brands } }).userAgentData?.brands ?? [];

/**
 * Which browser fillfree is in, for its words. The Firefox build is Firefox's. Edge installs from
 * Chrome's store, so a Chromium build tells Edge by the brand it gives. Any other Chromium browser
 * gets Chrome's words, the nearest to its own.
 */
export function whichBrowser(
  build: string = import.meta.env.BROWSER,
  brands: Brands = brandsHere(),
): Browser {
  if (build === 'firefox') return 'firefox';
  if (build === 'edge' || brands.some(({ brand }) => brand === 'Microsoft Edge')) return 'edge';
  return 'chrome';
}

/** The two steps to pin fillfree: where the extensions menu is, and what pins fillfree in it. */
export const PIN_STEPS: Readonly<Record<Browser, readonly [string, string]>> = {
  chrome: ['Open Extensions, the puzzle piece in your toolbar', 'Click the pin next to fillfree'],
  edge: [
    'Open Extensions, the puzzle piece in your toolbar',
    'Click “Show in toolbar”, the eye next to fillfree',
  ],
  firefox: [
    'Open Extensions, the puzzle piece in your toolbar',
    'Click the gear next to fillfree, then “Pin to Toolbar”',
  ],
};
