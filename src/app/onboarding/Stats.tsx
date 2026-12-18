import type { HTMLAttributes } from 'react';
import { CountUp } from '../../ui/components/CountUp';
import type { Stagger } from '../../ui/components/moment';
import styles from './stats.module.css';

/** A step's numbers in a row, each with the words that read on from it, as practice done has. */
export function Stats({ className, ...list }: HTMLAttributes<HTMLUListElement>) {
  return <ul className={`${styles['stats'] ?? ''} ${className ?? ''}`} {...list} />;
}

/**
 * One of a step's numbers, rolling up, with the words that read on from it; with `play` off, it
 * stands at its count from the start.
 */
export function Stat({
  count,
  words,
  startAt,
  play = true,
}: {
  count: number;
  words: (count: number) => string;
  startAt: Stagger;
  play?: boolean;
}) {
  return (
    <li className={styles['stat']}>
      {/* The number rolls up and its words follow the number shown ("1 field", then "2 fields");
          unseen in the same place, the words it ends on keep their room, so the line under it
          never rewraps. Screen readers hear it once, with its words. */}
      <CountUp to={count} play={play} startAt={startAt} quick>
        {(shown, number) => (
          <>
            <span aria-hidden="true" className={styles['number']}>
              {number}
            </span>
            <span aria-hidden="true" className={styles['words']}>
              <span>{words(shown)}</span>
              <span className={styles['room']}>{words(count)}</span>
            </span>
          </>
        )}
      </CountUp>
      <span className={styles['spoken']}>{`${String(count)} ${words(count)}`}</span>
    </li>
  );
}
