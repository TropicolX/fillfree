import { Highlighter } from '../../ui/components/Brand';
import type { dueOf } from './next-steps';
import styles from './application.module.css';

/*
 * A next step's day under its words (DESIGN 7, "The Applications head", step (b)): on the
 * highlighter where it's due today or past and not done, as yellow is the next thing to do, and
 * in the muted small type otherwise. The words say "Overdue since" as well, so colour isn't the
 * only sign.
 */
export function StepDay({
  id,
  day,
  hidden = false,
}: {
  /** Its id, as it describes the step. */
  id: string;
  day: NonNullable<ReturnType<typeof dueOf>>;
  /** Left out of what's read in place, where the step's box reads it as its description. */
  hidden?: boolean;
}) {
  return (
    <span
      id={id}
      className={day.byToday ? styles['dayNext'] : styles['day']}
      {...(hidden ? { 'aria-hidden': 'true' } : {})}
    >
      {day.byToday ? <Highlighter size="label">{day.words}</Highlighter> : day.words}
    </span>
  );
}
