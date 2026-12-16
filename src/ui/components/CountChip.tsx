import styles from './count-chip.module.css';

/*
 * How many are under a title, on a small tinted chip after it (DESIGN 7): a board column's cards.
 * Read with the title, as "Applied 4".
 */
export function CountChip({ count }: { count: number }) {
  return <span className={styles['chip']}>{count.toLocaleString()}</span>;
}
