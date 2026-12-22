import type { WeekDays as Week } from './applications/weekly-goal';
import { writtenIn } from '../lib/written-in';
import moment from '../ui/components/moment.module.css';
import styles from './week-days.module.css';

/** Monday 1 January 2024: a week's days by their number, from 1 (Monday) to 7 (Sunday). */
const dateOf = (weekday: number) => new Date(2024, 0, weekday);

/**
 * The week as a head draws it where there's no weekly goal (DESIGN 7, "The week as its days"): the
 * goal's bar's segments, one a day from the week's first, each day's letter under it. A day one
 * went is done, the rest empty, and today's letter is on the highlighter. `filling` is a day one
 * has just gone on: its segment fills from the left (DESIGN 7, "Progress moves where it's seen").
 * Hidden from screen readers: the words beside it say the week.
 */
export function WeekDays({ sent, today, firstDay, filling }: Week & { filling?: number }) {
  const letter = new Intl.DateTimeFormat(writtenIn(), { weekday: 'narrow' });
  return (
    <div className={styles['days']} aria-hidden="true">
      {sent.map((count, index) => (
        <span
          key={index}
          className={styles['day']}
          data-state={count > 0 ? 'done' : 'upcoming'}
          data-today={index === today ? '' : undefined}
        >
          {index === filling ? (
            <span className={styles['mark']} data-filling="">
              <span className={`${styles['fill'] ?? ''} ${moment['fill'] ?? ''}`} />
            </span>
          ) : (
            <span className={styles['mark']} />
          )}
          <span className={styles['letter']}>
            {letter.format(dateOf(((firstDay - 1 + index) % 7) + 1))}
          </span>
        </span>
      ))}
    </div>
  );
}
