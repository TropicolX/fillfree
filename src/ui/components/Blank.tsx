import type { ReactNode } from 'react';
import styles from './blank.module.css';

/**
 * Where something will land on an empty page (DESIGN 7, "An empty page shows what comes"): a clean
 * sheet, in the shape `className` gives it, lying where the thing will. Nothing on it moves, so it
 * isn't read as loading; hidden from screen readers, as the words beside it say what lands there. A
 * sheet for a thing with parts holds theirs, as an interview's holds its lines.
 */
export function Blank({
  className,
  is = 'sheet',
  children,
}: {
  className?: string | undefined;
  /**
   * A sheet of its own, a line of words still to be written, in the type `className` gives it, or
   * something on a page that isn't paper: a logo, a button, a skill.
   */
  is?: 'sheet' | 'line' | 'mark';
  children?: ReactNode;
}) {
  return (
    <span className={`${styles[is] ?? ''} ${className ?? ''}`.trim()} data-blank aria-hidden="true">
      {children}
    </span>
  );
}
