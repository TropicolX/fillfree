/**
 * How many staggers (100 ms each) after its screen appears a moment starts. base.css has a rule for
 * each, and a test keeps them matched, so a moment never quietly starts at once.
 */
export type Stagger =
  0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20;

export const LAST_STAGGER = 20;

/** The attribute that starts a moment `stagger` steps in: `<span {...at(3)}>`. */
export const at = (stagger: Stagger) => ({ 'data-at': stagger });

/**
 * A CSS time in milliseconds: "320ms", or ".32s" as a built stylesheet shortens it; undefined when
 * it isn't one.
 */
export function msOf(time: string): number | undefined {
  const found = /^(\d*\.?\d+)(ms|s)$/.exec(time.trim());
  if (found === null) return undefined;
  const amount = Number(found[1]);
  return found[2] === 's' ? amount * 1000 : amount;
}

/**
 * A motion token's time in milliseconds, as `element`'s styles give it (`--moment-count`), for a
 * moment timed in code; `fallback` when it's missing or isn't a time.
 */
export const timeOf = (
  token: string,
  fallback: number,
  element: Element = document.documentElement,
): number => msOf(getComputedStyle(element).getPropertyValue(token)) ?? fallback;

/**
 * How far apart a run's fields fill (SPEC 4.1's big moment, and the side panel's on a real form):
 * the moments' stagger, about 100 ms, or all at once with reduced motion.
 */
export const fillPace = (): number =>
  matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : timeOf('--moment-stagger', 100);

/**
 * How long a picked answer's fill takes to sweep in (SPEC 4.1's small moment), held before the
 * pick goes on: `--moment-pick`, or no time with reduced motion, where it's filled at once.
 */
export const pickTime = (): number =>
  matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : timeOf('--moment-pick', 360);
