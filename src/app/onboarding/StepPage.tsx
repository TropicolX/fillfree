import { type ReactNode, useEffect, useRef } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { Offline } from '../../ui/components/Offline';
import styles from './step.module.css';

/**
 * One step of setup (DESIGN.md section 7, "Setup on their own paper"): the bar, then the step's
 * words and its one action at the left and a desk at the right, on one lit wall. Focus moves to the
 * title when the step shows, so the keyboard starts there and screen readers announce the step; and
 * again where the step moves on under a press whose button has gone.
 */
export function StepPage({
  bar,
  title,
  lead,
  state,
  footer,
  desk,
  deskAs = 'picture',
  says,
  children,
}: {
  /** The bar across the top: how far they are, and the ways out. */
  bar?: ReactNode;
  /** What this step is at, in a few words; its news is on the highlighter. */
  title: ReactNode;
  lead?: ReactNode;
  /** What the step is at: where it changes, its new words come in as a new step's do. */
  state?: string;
  /** One quiet line under what the step asks, such as another way. */
  footer?: ReactNode;
  /** What lies on the desk: their own paper, and what this step puts beside it. */
  desk?: ReactNode;
  /**
   * A picture of what the words say, which a narrow window does without; or a part of the step,
   * with something in it to use, which a narrow one has under the words; or a page of someone
   * else's, which lies under the title with what the step presses beside it at the right, as the
   * browser has fillfree's panel, in view as the page scrolls by.
   */
  deskAs?: 'picture' | 'part' | 'page';
  /** What's said aloud as it comes, where the words that say it come in without a press. */
  says?: string | undefined;
  children?: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const isOpen = useRef(false);
  useEffect(() => {
    // Later, only where what had the keyboard has gone: a press that moves the step on takes its
    // own button with it, or hides it, and a hidden one still has the keyboard for a moment.
    const at = document.activeElement;
    if (isOpen.current && at !== null && at !== document.body && at.checkVisibility()) return;
    isOpen.current = true;
    heading.current?.focus();
  }, [state]);
  const isBeside = deskAs === 'page';
  const beside = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const held = beside.current;
    if (!isBeside || held === null) return;
    const watch = new ResizeObserver(() => {
      held.style.setProperty('--beside-height', `${String(held.offsetHeight)}px`);
    });
    watch.observe(held);
    return () => {
      watch.disconnect();
    };
  }, [isBeside]);
  return (
    <div className={styles['page']}>
      <Offline>Everything here works without it, except connecting an AI.</Offline>
      {bar}
      <main className={styles['two']} data-desk={deskAs}>
        <div className={styles['words']}>
          <h1 ref={heading} tabIndex={-1} className={styles['title']}>
            <span key={state} className={styles['comes']}>
              {title}
            </span>
          </h1>
          {lead !== undefined && (
            <div
              key={`lead ${state ?? ''}`}
              className={`${styles['lead'] ?? ''} ${styles['comes'] ?? ''}`}
            >
              {lead}
            </div>
          )}
          {isBeside ? (
            <div ref={beside} className={styles['beside']}>
              {children}
            </div>
          ) : (
            children
          )}
          {footer !== undefined && (
            <div
              key={`foot ${state ?? ''}`}
              className={`${styles['foot'] ?? ''} ${styles['comes'] ?? ''}`}
            >
              {footer}
            </div>
          )}
        </div>
        {desk !== undefined && (
          <div
            className={styles['desk']}
            data-as={deskAs}
            aria-hidden={deskAs === 'picture' || undefined}
          >
            {desk}
          </div>
        )}
      </main>
      <VisuallyHidden role="status">{says}</VisuallyHidden>
    </div>
  );
}

/** What a step has to press, its one main button first. */
export const Acts = ({ children }: { children: ReactNode }) => (
  <div className={`${styles['acts'] ?? ''} ${styles['comes'] ?? ''}`}>{children}</div>
);
