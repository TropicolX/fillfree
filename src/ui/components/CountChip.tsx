import styles from './count-chip.module.css';

/*
 * How many are under a title, on a small tinted chip after it (DESIGN 7): a board column's cards,
 * an Interviews part's interviews. Read with the title, as "Coming up 2".
 */
export function CountChip({ count }: { count: number }) {
  return <span className={styles['chip']}>{count.toLocaleString()}</span>;
}
