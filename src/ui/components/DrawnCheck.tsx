import styles from './drawn-check.module.css';

/**
 * A check that draws itself from the left as it comes, as a pen does: something's done. It's as big
 * as the type beside it and in its colour, and says nothing by itself: words that say what's done
 * are always beside it.
 */
export function DrawnCheck() {
  return (
    <svg className={styles['check']} viewBox="0 0 18 18" aria-hidden="true">
      <path d="M3.5 9.5 7.2 13 14.5 5.2" />
    </svg>
  );
}
