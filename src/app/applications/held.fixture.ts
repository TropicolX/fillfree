import { vi } from 'vitest';
import { HELD_FOR } from './held';

/**
 * Holds a ticked step's moment (`HELD_FOR`) until the test says it's over, so a test acts in it at
 * its own pace. On a slow machine more than the moment passed between a tick and the next click,
 * and the row left from under the click. Only timers set for the moment's length are held; every
 * other runs as it would.
 */
export function holdMoments() {
  const { setTimeout: set, clearTimeout: clear } = globalThis;
  const waiting = new Map<number, () => void>();
  let next = 0;
  const setting = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((
    handler: TimerHandler,
    delay?: number,
    ...rest: unknown[]
  ) => {
    if (delay !== HELD_FOR || typeof handler !== 'function') return set(handler, delay, ...rest);
    const run = handler as (...given: unknown[]) => void;
    next -= 1;
    waiting.set(next, () => {
      run(...rest);
    });
    return next;
  }) as typeof setTimeout);
  const clearing = vi.spyOn(globalThis, 'clearTimeout').mockImplementation((id) => {
    if (typeof id !== 'number' || !waiting.delete(id)) clear(id);
  });
  return {
    /** Ends every moment held so far, then gives the page as long as it had after a moment. */
    async pass() {
      setting.mockRestore();
      clearing.mockRestore();
      const due = [...waiting.values()];
      waiting.clear();
      for (const run of due) run();
      await new Promise((resolve) => set(resolve, 200));
    },
  };
}

/**
 * How the row holding `box`, a step's, fades in its moment: each animation on the row itself, when
 * it starts, how long it runs, and the opacity it ends at (DESIGN 5.4, "a ticked step fades out
 * over its moment's last 120ms"), to the millisecond: Firefox works out the delay's `calc()` as
 * 480.00003.
 */
export const fadeOf = (box: Element) =>
  (box.closest('li')?.getAnimations() ?? []).map((animation) => {
    const { delay, duration } = animation.effect?.getTiming() ?? {};
    const frames = (animation.effect as KeyframeEffect).getKeyframes();
    return { delay: Math.round(Number(delay)), duration, to: frames.at(-1)?.['opacity'] };
  });

/**
 * Each transition running on `element`, as a tick starts them (DESIGN 6, "Checkboxes, radios and
 * switches"): what it moves, when it starts and how long it runs, to the millisecond, in the order
 * of what it moves.
 */
export const transitionsOf = (element: Element) =>
  element
    .getAnimations()
    .filter((each): each is CSSTransition => each instanceof CSSTransition)
    .map((each) => {
      const { delay, duration } = each.effect?.getTiming() ?? {};
      return { moves: each.transitionProperty, delay: Math.round(Number(delay)), duration };
    })
    .sort((one, other) => one.moves.localeCompare(other.moves));
