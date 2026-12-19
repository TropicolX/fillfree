import type { ReactNode } from 'react';
import styles from './slot.module.css';

/**
 * Where something will land on an empty page (DESIGN 7, "An empty page shows what comes"): its
 * outline, dashed, in the shape `className` gives it. Never filled and never moving, so it isn't
 * read as loading; hidden from screen readers, as the words beside it say what lands there. A
 * slot for a thing with parts holds their slots, as an interview card holds its lines. `line` is
 * a line of words, in the type `className` gives it.
 */
export function Slot({
  className,
  line = false,
  children,
}: {
  className?: string;
  line?: boolean;
  children?: ReactNode;
}) {
  const shape = `${styles['slot'] ?? ''} ${line ? (styles['line'] ?? '') : ''} ${className ?? ''}`;
  return (
    <span className={shape} aria-hidden="true">
      {children}
    </span>
  );
}
