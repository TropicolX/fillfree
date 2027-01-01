import { useEffect, useLayoutEffect, type RefObject } from 'react';

const HEADINGS = 'h1, h2, h3, h4, h5, h6';

/** The headings before a part of the page, the nearest first. */
function headingsOver(part: Element): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(HEADINGS)]
    .filter(
      (heading) =>
        !part.contains(heading) &&
        (heading.compareDocumentPosition(part) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
    )
    .reverse();
}

/** Gives the focus to the first of them that's still there and can have it. */
function focusOneOf(headings: HTMLElement[]) {
  for (const heading of headings) {
    if (!heading.isConnected) continue;
    if (!heading.hasAttribute('tabindex')) {
      heading.tabIndex = -1;
      const leave = () => {
        heading.removeAttribute('tabindex');
      };
      heading.addEventListener('blur', leave, { once: true });
    }
    heading.focus({ preventScroll: true });
    if (document.activeElement === heading) return;
  }
}

/**
 * Keeps the keyboard's place where a press takes its own button away, as “Try again” does once what
 * it asked for has come: the heading it was under takes the focus, unless what came has taken it.
 */
export function useHandsOn(part: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const element = part.current;
    return () => {
      // Still on the page here, and gone by the time anything else can look.
      if (element?.contains(document.activeElement) !== true) return;
      leaving.set(part, headingsOver(element));
    };
  }, [part]);
  useEffect(
    () => () => {
      const headings = leaving.get(part);
      leaving.delete(part);
      if (headings === undefined) return;
      // After every effect of what came in its place, so one that takes the focus has it.
      queueMicrotask(() => {
        const at = document.activeElement;
        if (at === null || at === document.body) focusOneOf(headings);
      });
    },
    [part],
  );
}

/** What each part that had the focus was under, from its going to the effects after it. */
const leaving = new WeakMap<RefObject<HTMLElement | null>, HTMLElement[]>();
