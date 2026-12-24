import moment from '../../ui/components/moment.module.css';
import styles from './stories.module.css';

/**
 * The check in a marker of what's covered: a common question a story is on, or a part a story has.
 * One just covered `pops` in it, `at` the hundred milliseconds in that its turn among several is.
 */
export function Tick({ pops, at = 0 }: { pops?: boolean; at?: number }) {
  return (
    <svg
      className={`${styles['tick'] ?? ''} ${pops === true ? (moment['pop'] ?? '') : ''}`.trim()}
      {...(at > 0 && { 'data-at': at })}
      viewBox="0 0 24 24"
      strokeWidth="3"
    >
      <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
