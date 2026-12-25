import { useState } from 'react';
import { range } from '../../lib/text';
import { writtenIn } from '../../lib/written-in';
import { firstDayOf } from '../applications/weekly-goal';
import { shortDay } from '../short-day';
import { type DayMark, type Marked, weeksOf } from './weeks';
import styles from './interviews.module.css';

/** Monday 1 January 2024: a week's days by their number, from 1 (Monday) to 7 (Sunday). */
const dateOf = (weekday: number) => new Date(2024, 0, weekday);

/** The key under the weeks, each mark with its words. */
const KEY: readonly { mark: DayMark; words: string }[] = [
  { mark: 'done', words: 'Done' },
  { mark: 'coming', words: 'Coming up' },
  { mark: 'needs', words: 'Say which application' },
];

/** A day of theirs, never with its year: they're six weeks at most. */
const dayWords = (date: Date) => shortDay(date.getTime(), date.getTime());

/*
 * The weeks beside the Interviews list (DESIGN 7, "What's next leads: Interviews and an
 * application"): from this one to the last interview coming up's, under the days they cover, each
 * day an interview falls on marked as a step is, done, to come, or needing them, with a key to the
 * marks there under them. With nothing on any of their days, they aren't there. Hidden from screen
 * readers: the list beside them says each interview.
 */
export function InterviewWeeks({ marked, now }: { marked: readonly Marked[]; now: number }) {
  const [firstDay] = useState(() => firstDayOf());
  const weeks = weeksOf(marked, now, firstDay);
  if (weeks === undefined) return null;
  const locale = writtenIn();
  const letter = new Intl.DateTimeFormat(locale, { weekday: 'narrow' });
  const number = new Intl.DateTimeFormat(locale, { day: 'numeric' });
  return (
    <div className={styles['weeks']} aria-hidden="true">
      <p className={styles['weeksName']}>{range(dayWords(weeks.first), dayWords(weeks.last))}</p>
      <div className={styles['weekDays']}>
        {Array.from({ length: 7 }, (_, index) => (
          <span key={index} className={styles['weekday']}>
            {letter.format(dateOf(((firstDay - 1 + index) % 7) + 1))}
          </span>
        ))}
        {weeks.days.map(({ date, mark, today, over }) => (
          <span
            key={date.getTime()}
            className={styles['day']}
            data-mark={mark}
            data-today={today ? '' : undefined}
            data-over={over ? '' : undefined}
          >
            {number.format(date)}
          </span>
        ))}
      </div>
      <ul className={styles['key']}>
        {KEY.filter(({ mark }) => weeks.marks.has(mark)).map(({ mark, words }) => (
          <li key={mark} className={styles['keyItem']}>
            <span className={styles['keyMark']} data-mark={mark} />
            {words}
          </li>
        ))}
      </ul>
    </div>
  );
}
