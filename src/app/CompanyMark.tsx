import { initialsOf } from './feed/initials';
import styles from './company-mark.module.css';

/**
 * A company's initials on a tinted tile, where a logo would be: beside a job in the feed, and
 * smaller on an application's card on the board. Hidden from screen readers, as the company's
 * name is said beside it.
 */
export function CompanyMark({ company, size = 'row' }: { company: string; size?: 'row' | 'card' }) {
  return (
    <span className={styles['mark']} data-size={size} aria-hidden="true">
      {initialsOf(company)}
    </span>
  );
}
