import { useLayoutEffect, useRef, type RefObject } from 'react';

/** A box as tall as its words, so all of them show. The height is the box's outside, border too. */
export function grow(box: HTMLTextAreaElement) {
  box.style.height = 'auto';
  box.style.height = `${String(box.scrollHeight + box.offsetHeight - box.clientHeight)}px`;
}

/**
 * The box grows to its words as they change, and again as they wrap anew: as its width changes (the
 * window's, or a scroll bar's beside it) and as a font they're in loads, which first fits them in
 * the fallback's narrower letters. Its rows are the least it shows, and a max-height in its styles
 * the most, past which it scrolls. Nothing is done while there are no words.
 *
 * It looks after every render, not only as the words change: a box that goes as its card moves on
 * and comes back with the same words is a new box, and is fitted and watched as it's drawn (the
 * telling steps' box back from the check).
 */
export function useGrow(box: RefObject<HTMLTextAreaElement | null>, words: string | undefined) {
  // The box and the words it was last fitted to.
  const fitted = useRef<{ drawn: HTMLTextAreaElement | null; words: string | undefined }>({
    drawn: null,
    words: undefined,
  });
  useLayoutEffect(() => {
    const drawn = words === undefined ? null : box.current;
    const last = fitted.current;
    fitted.current = { drawn, words };
    if (drawn === null) return;
    if (drawn !== last.drawn || words !== last.words) grow(drawn);
    // Only a new width wraps the words anew: dragging it taller, or growing it, changes its height.
    let width = drawn.clientWidth;
    const watch = new ResizeObserver(() => {
      if (drawn.clientWidth === width) return;
      width = drawn.clientWidth;
      grow(drawn);
    });
    watch.observe(drawn);
    const again = () => {
      grow(drawn);
    };
    document.fonts.addEventListener('loadingdone', again);
    return () => {
      watch.disconnect();
      document.fonts.removeEventListener('loadingdone', again);
    };
  });
}
