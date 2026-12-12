import type { Flag } from '../../tailoring/traced';
import styles from './flag-list.module.css';
import { flagWords } from './tailoring-words';

/** Why what their AI wrote was flagged, a line each, under what it's about. */
export function FlagList({ flags }: { flags: readonly Flag[] }) {
  if (flags.length === 0) return null;
  return (
    <ul className={styles['flags']}>
      {flags.map((flag) => {
        const words = flagWords(flag);
        return (
          <li key={words} className={styles['flag']}>
            <svg
              className={styles['icon']}
              viewBox="0 0 24 24"
              strokeWidth="2.2"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9.5" />
              <path d="M12 7.5v5.5M12 16.5v.01" strokeLinecap="round" />
            </svg>
            {words}
          </li>
        );
      })}
    </ul>
  );
}
