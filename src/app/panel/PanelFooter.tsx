import { useLayoutEffect, useRef, type ReactNode } from 'react';
import styles from './panel-footer.module.css';

/**
 * A view's way on, last in the view (DESIGN 7, "The panel's footer"): pinned to the panel's bottom
 * edge while the view runs on under it, and in its place once the view's end is in sight. Not
 * while a card asks, as the card has its own way on. While it's pinned the page keeps its height
 * as scroll padding, so whatever takes focus is scrolled clear of it, not under it. While the view
 * runs on under it, the view fades into it over its divider, so a cut between two rows still reads
 * as more to come.
 */
export function PanelFooter({ pinned, children }: { pinned: boolean; children: ReactNode }) {
  const footer = useRef<HTMLDivElement>(null);
  const fade = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const element = footer.current;
    if (!pinned || element === null) return;
    const page = document.documentElement;
    const keepClear = () => {
      // Its height and the fade's over it: what takes focus is clear of both.
      const height = `${String(element.offsetHeight + (fade.current?.offsetHeight ?? 0))}px`;
      page.style.scrollPaddingBottom = height;
      // Its own buttons are always in that strip: they cancel it, or a focus there scrolls the
      // page by the footer's height for nothing.
      element.style.setProperty('--pinned-height', height);
    };
    keepClear();
    const resized = new ResizeObserver(keepClear);
    resized.observe(element);
    // Over the view it sits on the page's bottom edge; in its place at the end, the body's padding
    // is under it. Seen whole in the page short of its bottom pixel, it's in its place.
    const over = new IntersectionObserver(
      ([seen]) => {
        element.toggleAttribute('data-over', seen !== undefined && seen.intersectionRatio < 1);
      },
      { root: document, rootMargin: '0px 0px -1px 0px', threshold: 1 },
    );
    over.observe(element);
    return () => {
      resized.disconnect();
      over.disconnect();
      element.removeAttribute('data-over');
      page.style.removeProperty('scroll-padding-bottom');
      element.style.removeProperty('--pinned-height');
    };
  }, [pinned]);
  return (
    <div ref={footer} className={styles['footer']} data-pinned={pinned || undefined}>
      {pinned && <span ref={fade} className={styles['fade']} aria-hidden="true" />}
      {children}
    </div>
  );
}
