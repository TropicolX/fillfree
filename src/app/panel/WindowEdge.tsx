import { useLayoutEffect, useRef } from 'react';
import styles from './window-edge.module.css';

/**
 * The window's edge where nothing is pinned (DESIGN 7, "A fade at the window's edge"): after the
 * panel's body, where its end is, and while that end is out of sight the view fades into the panel
 * over the window's last 40px, so a cut always reads as more to come. Where a footer is pinned, its
 * own fade does this over its divider, and this one stands down.
 */
export function WindowEdge() {
  const edge = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = edge.current;
    if (element === null) return;
    const seen = new IntersectionObserver(
      ([end]) => {
        element.toggleAttribute('data-over', end !== undefined && !end.isIntersecting);
      },
      { root: document },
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
