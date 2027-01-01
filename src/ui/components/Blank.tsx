import type { ReactNode } from 'react';
import styles from './blank.module.css';

/**
 * Where something will land on an empty page (DESIGN 7, "An empty page shows what comes"): a clean
 * sheet, in the shape `className` gives it, lying where the thing will. Nothing on it moves, so it
 * isn't read as loading; hidden from screen readers, as the words beside it say what lands there. A
 * sheet for a thing with parts holds theirs, as an interview's holds its lines. `line` is a line of
 * words still to be written, in the type `className` gives it.
 */
export function Blank({
  className,
  line = false,
  children,
}: {
  className?: string | undefined;
  line?: boolean;
  children?: ReactNode;
}) {
  const shape = `${(line ? styles['line'] : styles['sheet']) ?? ''} ${className ?? ''}`.trim();
  return (
    <span className={shape} aria-hidden="true">
      {children}
    </span>
  );
}
