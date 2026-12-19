import { useEffect, useRef, type ReactNode } from 'react';
import { useSettle } from './settle';
import styles from './step.module.css';

/**
 * One onboarding step's page (SPEC 4.1, built to the onboarding reference): the canvas, one column,
 * the step's title and lead, then what the step asks; in the window's middle where it's shorter
 * than the window, and never moving under the person (`useSettle`). The bar above names the step,
 * so the page doesn't name it again. Focus moves to the title when the step shows, so the keyboard
 * starts there and screen readers announce the step. Something can sit beside the step, as the
 * side panel does on the practice run: to the right of the title and what follows it on a wide
 * window, level with the title's highlighter, under the title on a narrow one, and next after the
 * title for the keyboard either way.
 */
export function StepPage({
  bar,
  title,
  lead,
  footer,
  beside,
  aside,
  asideAs = 'picture',
  children,
}: {
  /** The bar across the top: where the person is, and "skip setup". */
  bar?: ReactNode;
  /** The step's title, in `--type-step`, with its key word on the highlighter. */
  title: ReactNode;
  lead?: ReactNode;
  /** One quiet line at the foot of the page, such as where the step's data goes. */
  footer?: ReactNode;
  /**
   * What sits beside the title and lead alone, such as what setup has given fillfree so far: to
   * their right on a wide window, level with the title's highlighter, under the lead on a narrow
   * one. Never taller than they are, so what the step asks never moves down for it.
   */
  beside?: ReactNode;
  /** What sits beside the step, such as the practice run's side panel. */
  aside?: ReactNode;
  /**
   * What's beside the step: a picture, at its own height (practice done's), or a side panel, which
   * runs to the window's foot as a browser's own side panel runs its height (the practice run, as
   * its reference draws it). Either starts level with the title's highlighter, so the two halves
   * share their top line.
   */
  asideAs?: 'picture' | 'panel';
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const column = useRef<HTMLElement>(null);
  useSettle(column);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <div className={styles['page']}>
      {bar}
      <main
        ref={column}
        className={styles['column']}
        data-aside={aside === undefined ? undefined : asideAs}
      >
        <div className={styles['intro']} data-beside={beside === undefined ? undefined : ''}>
          <h1 ref={heading} tabIndex={-1} className={styles['title']}>
            {title}
          </h1>
          {lead !== undefined && <p className={styles['lead']}>{lead}</p>}
          {beside !== undefined && <div className={styles['beside']}>{beside}</div>}
        </div>
        {aside !== undefined && <div className={styles['aside']}>{aside}</div>}
        {/* Beside an aside, what the step asks is one block, so the grid has the title's row and
            this one, however many parts the step has. */}
        {aside === undefined ? children : <div className={styles['body']}>{children}</div>}
      </main>
      {footer !== undefined && <footer className={styles['footer']}>{footer}</footer>}
    </div>
  );
}
