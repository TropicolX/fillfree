import { at, type Stagger } from './moment';
import styles from './stamp.module.css';

/**
 * fillfree's mark that its part is done: a yellow tile with the check, turned a little, landing as
 * it shows (`--moment-stamp`). Where it sits is the caller's, by `className`. Screen readers skip
 * it: the words beside it say what's done.
 */
export function Stamp({
  className,
  startAt,
  isStill = false,
}: {
  className?: string | undefined;
  startAt?: Stagger;
  /** There already, as where it landed on an earlier visit. */
  isStill?: boolean;
}) {
  return (
    <span
      className={`${styles['stamp'] ?? ''} ${className ?? ''}`}
      data-still={isStill ? '' : undefined}
      aria-hidden="true"
      {...(startAt === undefined ? {} : at(startAt))}
    >
      <svg viewBox="0 0 24 24">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
    </span>
  );
}
