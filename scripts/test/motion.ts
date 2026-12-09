import type { BrowserCommand } from 'vitest/node';

/*
 * The browser tests run with reduced motion, as a person can ask for in their system's settings
 * (`vitest.config.ts`): nothing waits for an entrance to settle before it can be pressed. A test of
 * the motion itself turns it on for the page its file runs in, and off again after
 * (`src/ui/browser-test-motion.ts`). Each worker has a page of its own, so no other file sees it.
 */

/** What the browser tests' page asks for when no test has turned motion on. */
export const STILL = 'reduce';

/** Turns motion on or off for the page the test runs in. */
export const motion: BrowserCommand<[on: boolean]> = async ({ page }, on) => {
  await page.emulateMedia({ reducedMotion: on ? 'no-preference' : STILL });
};
