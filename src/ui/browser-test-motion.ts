import { onTestFinished, vi } from 'vitest';
import { commands } from 'vitest/browser';

declare module 'vitest/browser' {
  interface BrowserCommands {
    /** Turns motion on or off for the page the test runs in (`scripts/test/motion.ts`). */
    motion: (on: boolean) => Promise<void>;
  }
}

/**
 * Runs the test it's called in with motion, as most people have it. The browser tests run with
 * reduced motion otherwise (`vitest.config.ts`), so a test of the motion itself asks for it.
 */
export async function withMotion(): Promise<void> {
  await commands.motion(true);
  onTestFinished(() => commands.motion(false));
}

/**
 * Keeps every animation the page makes from now on, by the element it's on. One that's over has left
 * `getAnimations`, and on a slow run a press can take twice as long as the glide it starts (702ms in
 * Firefox, against 320ms).
 */
export function keepAnimations(): (element: Element | null | undefined) => Animation[] {
  const animate = vi.spyOn(Element.prototype, 'animate');
  return (element) =>
    animate.mock.results.flatMap((made, at) =>
      made.type === 'return' && animate.mock.contexts[at] === element ? [made.value] : [],
    );
}

/**
 * What's moving in `inside`, the page unless it's given, and comes to an end. A wait's mark and its
 * lines go on for as long as it lasts (DESIGN.md section 5.4): `finish()` throws on one of those,
 * and its `finished` never comes. Nor is the time left to undo waited for: by its end there's
 * nothing to undo.
 */
export const ending = (inside: Element | Document = document): Animation[] =>
  (inside instanceof Element
    ? inside.getAnimations({ subtree: true })
    : inside.getAnimations()
  ).filter(
    ({ effect }) =>
      effect?.getComputedTiming().endTime !== Infinity &&
      !(effect instanceof KeyframeEffect && effect.target?.hasAttribute('data-time-left')),
  );

/** Takes everything on its way in `inside` to where it's going. */
export function endMotion(inside?: Element | Document): void {
  for (const each of ending(inside)) each.finish();
}

/** Once everything on its way in `inside` has come to rest by itself. */
export async function motionEnds(inside?: Element | Document): Promise<void> {
  await Promise.all(ending(inside).map(async (each) => each.finished));
}
