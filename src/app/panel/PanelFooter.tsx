import { useLayoutEffect, useRef, type ReactNode } from 'react';
import styles from './panel-footer.module.css';

/**
 * A view's way on, last in the view (DESIGN 7, "The panel's footer"): pinned to the panel's bottom
 * edge while the view runs on under it, and in its place once the view's end is in sight. Not
 * while a card asks, as the card has its own way on. While it's pinned the page keeps its height
 * as scroll padding, so whatever takes focus is scrolled clear of it, not under it.
 */
export function PanelFooter({ pinned, children }: { pinned: boolean; children: ReactNode }) {
  const footer = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = footer.current;
    if (!pinned || element === null) return;
    const page = document.documentElement;
    const keepClear = () => {
      const height = `${String(element.offsetHeight)}px`;
      page.style.scrollPaddingBottom = height;
      // Its own buttons are always in that strip: they cancel it, or a focus there scrolls the
      // page by the footer's height for nothing.
      element.style.setProperty('--pinned-height', height);
    };
    keepClear();
    const resized = new ResizeObserver(keepClear);
    resized.observe(element);
    return () => {
      resized.disconnect();
      page.style.removeProperty('scroll-padding-bottom');
      element.style.removeProperty('--pinned-height');
    };
  }, [pinned]);
  return (
    <div ref={footer} className={styles['footer']} data-pinned={pinned || undefined}>
      {children}
    </div>
  );
}
