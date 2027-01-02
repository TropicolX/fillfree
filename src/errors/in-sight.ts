import { type RefObject, useLayoutEffect } from 'react';

/**
 * Brings what a press came to into the window as it appears: under a button at the window's foot,
 * it would be said and never seen. Only where what has the keyboard stays in sight too, so someone
 * who has gone on elsewhere isn't taken from it, and what fails as a page opens moves nothing.
 */
export function useInSight(part: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const at = document.activeElement;
    const box = part.current;
    if (box === null || at === null || at === document.body) return;
    const from = at.getBoundingClientRect().top;
    if (from < 0 || box.getBoundingClientRect().bottom - from > innerHeight) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
  }, [part]);
}
