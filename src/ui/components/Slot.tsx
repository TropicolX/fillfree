import styles from './slot.module.css';

/**
 * Where something will land on an empty page (DESIGN 7, "An empty page shows what comes"): its
 * outline, dashed, in the shape `className` gives it. Never filled and never moving, so it isn't
 * read as loading; hidden from screen readers, as the words beside it say what lands there.
 */
export function Slot({ className }: { className?: string }) {
  return <span className={`${styles['slot'] ?? ''} ${className ?? ''}`} aria-hidden="true" />;
}
