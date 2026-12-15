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
      page.style.scrollPaddingBottom = `${String(element.offsetHeight)}px`;
    };
    keepClear();
    const resized = new ResizeObserver(keepClear);
    resized.observe(element);
    return () => {
      resized.disconnect();
      page.style.removeProperty('scroll-padding-bottom');
    };
  }, [pinned]);
  return (
    <div ref={footer} className={styles['footer']} data-pinned={pinned || undefined}>
      {children}
    </div>
  );
}
