import { useState } from 'react';
import { writtenIn } from '../../lib/written-in';
import { firstDayOf } from '../applications/weekly-goal';
import { monthsOf, type DayMark, type Marked } from './months';
import styles from './interviews.module.css';

/** Monday 1 January 2024: a week's days by their number, from 1 (Monday) to 7 (Sunday). */
const dateOf = (weekday: number) => new Date(2024, 0, weekday);

/** The key under the months, each mark with its words. */
const KEY: readonly { mark: DayMark; words: string }[] = [
  { mark: 'done', words: 'Done' },
  { mark: 'coming', words: 'Coming up' },
  { mark: 'needs', words: 'Say which application' },
];

/*
 * The months beside the Interviews list (DESIGN 7, "The month beside the list"): this month and
 * each after it up to the last interview coming up, each day an interview falls on marked as a
 * step is, done, to come, or needing them, with the key under them. Hidden from screen readers:
 * the list beside them says each interview.
 */
export function InterviewMonths({ marked, now }: { marked: readonly Marked[]; now: number }) {
  const [firstDay] = useState(() => firstDayOf());
  const months = monthsOf(marked, now, firstDay);
  const locale = writtenIn();
  const letter = new Intl.DateTimeFormat(locale, { weekday: 'narrow' });
  const number = new Intl.DateTimeFormat(locale, { day: 'numeric' });
  const thisYear = new Date(now).getFullYear();
  const letters = Array.from({ length: 7 }, (_, index) =>
    letter.format(dateOf(((firstDay - 1 + index) % 7) + 1)),
  );
  return (
    <div className={styles['months']} aria-hidden="true">
      {months.map(({ first, lead, days }) => (
        <div key={first.getTime()} className={styles['month']}>
          <p className={styles['monthName']}>
            {new Intl.DateTimeFormat(locale, {
              month: 'long',
              ...(first.getFullYear() === thisYear ? {} : { year: 'numeric' }),
            }).format(first)}
          </p>
          <div className={styles['monthDays']}>
            {letters.map((each, index) => (
              <span key={index} className={styles['weekday']}>
                {each}
              </span>
            ))}
            {days.map(({ date, mark, today }, index) => (
              <span
                key={date.getTime()}
                className={styles['day']}
                data-mark={mark}
                data-today={today ? '' : undefined}
                style={index === 0 ? { gridColumnStart: lead + 1 } : undefined}
              >
                {number.format(date)}
              </span>
            ))}
          </div>
        </div>
      ))}
      <ul className={styles['key']}>
        {KEY.map(({ mark, words }) => (
          <li key={mark} className={styles['keyItem']}>
            <span className={styles['keyMark']} data-mark={mark} />
            {words}
          </li>
        ))}
      </ul>
    </div>
  );
}
