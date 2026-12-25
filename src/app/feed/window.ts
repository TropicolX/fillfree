import { useLayoutEffect, useState, type RefObject } from 'react';

/*
 * Which rows of a long list are near the screen, so only those are drawn (SPEC 4.3: "The feed
 * stays smooth with 5,000+ jobs"). The list scrolls with the page, as every page does, rather
 * than in a box of its own: rows of one height, worked out from where the list is in the window.
 */

/**
 * Rows drawn above and below what's on screen, so a quick scroll or a Tab finds them there. Six
 * cover a fling of nearly 600px in a frame; each one more is a row more to draw on every jump.
 */
const OVERSCAN = 6;

/** The rows to draw, from the first to just before the last. */
export interface Drawn {
  from: number;
  to: number;
}

/**
 * The rows of a list `rows` long, each `height` tall, near the screen as it scrolls. One of them,
 * wherever it is, may be `more` taller: less than a row, so what's drawn past the screen covers it.
 */
export function useWindowed(
  list: RefObject<HTMLElement | null>,
  rows: number,
  height: number,
  more = 0,
): Drawn {
  const [drawn, setDrawn] = useState<Drawn>({ from: 0, to: Math.min(rows, OVERSCAN * 2) });
  // Before it's drawn, so a list that grew never shows its first rows alone.
  useLayoutEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const top = list.current?.getBoundingClientRect().top ?? 0;
      const from = Math.max(0, Math.floor((-top - more) / height) - OVERSCAN);
      const to = Math.min(rows, Math.ceil((innerHeight - top) / height) + OVERSCAN);
      setDrawn((now) => (now.from === from && now.to === to ? now : { from, to }));
    };
    const soon = () => {
      frame ||= requestAnimationFrame(measure);
    };
    measure();
    addEventListener('scroll', soon, { passive: true });
    addEventListener('resize', soon);
    return () => {
      removeEventListener('scroll', soon);
      removeEventListener('resize', soon);
      cancelAnimationFrame(frame);
    };
  }, [list, rows, height, more]);
  return drawn;
}
