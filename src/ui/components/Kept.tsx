import { at, type Stagger } from './moment';
import moment from './moment.module.css';
import styles from './kept.module.css';

/**
 * What was just kept: a check in the done colour, then how, as "Saved" or "Fixed", in the small
 * muted words. As it `lands` the check pops in, and its word with it, `after` as many staggers.
 */
export function Kept({ how, lands, after = 0 }: { how: string; lands: boolean; after?: Stagger }) {
  const play = lands ? at(after) : {};
  return (
    <span className={styles['kept']}>
      <span
        className={`${styles['check'] ?? ''} ${lands ? (moment['pop'] ?? '') : ''}`}
        aria-hidden="true"
        {...play}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2">
          <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span className={lands ? moment['in'] : undefined} {...play}>
        {how}
      </span>
    </span>
  );
}
