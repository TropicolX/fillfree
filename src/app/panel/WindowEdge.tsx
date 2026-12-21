import { useLayoutEffect, useRef } from 'react';
import styles from './window-edge.module.css';

/**
 * The window's edge where nothing is pinned (DESIGN 7, "A fade at the window's edge"): after the
 * panel's body, where its end is, and while the view's last is out of sight it fades into the panel
 * over the window's last 40px, so a cut always reads as more to come. Where a footer is pinned, its
 * own fade does this over its divider, and this one stands down.
 */
export function WindowEdge() {
  const edge = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = edge.current;
    if (element === null) return;
    // The end is in sight once the last of the view is: the body's padding past it isn't more.
    const body = element.previousElementSibling;
    const padding = body === null ? '0px' : getComputedStyle(body).paddingBottom;
    const seen = new IntersectionObserver(
      ([end]) => {
        element.toggleAttribute('data-over', end !== undefined && !end.isIntersecting);
      },
      { root: document, rootMargin: `0px 0px ${padding} 0px` },
    );
    seen.observe(element);
    return () => {
      seen.disconnect();
    };
  }, []);
  return (
    <div ref={edge} className={styles['edge']}>
      <span className={styles['fade']} aria-hidden="true" />
    </div>
  );
}
