/**
 * Whether this browser's build counts the anonymous daily totals (SPEC 2.9): Chrome's and Edge's
 * do from install; Firefox's waits for the person to allow them there. Read as it counts, never
 * as a module loads, so a script outside the extension can load what imports it.
 */
export const countedHere = (build: string = import.meta.env.BROWSER): boolean =>
  build !== 'firefox';
