import { Fragment } from 'react';
import type { Run } from '../../jobs/fit/marks';
import { at as startAt, LAST_STAGGER, type Stagger } from '../../ui/components/moment';
import swept from '../../ui/components/swept.module.css';
import styles from './marked-text.module.css';

/*
 * A line with what a job's fit names marked in it (DESIGN 7, "Its fit marked in the posting"): what
 * the profile has on the highlighter, what it doesn't show on the ground its words' pills have.
 */

export function MarkedText({
  text,
  marks,
}: {
  text: string;
  /** In the line's order, none over another; one the profile has, by its turn to be drawn. */
  marks: readonly (Run & { drawn?: number })[];
}) {
  return (
    <>
      {marks.map(({ from, to, drawn }, at) => (
        <Fragment key={from}>
          {text.slice(marks[at - 1]?.to ?? 0, from)}
          <mark
            className={
              drawn === undefined
                ? styles['lacks']
                : `${styles['has'] ?? ''} ${swept['swept'] ?? ''}`
            }
            {...(drawn !== undefined && startAt(Math.min(drawn, LAST_STAGGER) as Stagger))}
          >
            {text.slice(from, to)}
          </mark>
        </Fragment>
      ))}
      {text.slice(marks.at(-1)?.to ?? 0)}
    </>
  );
}
