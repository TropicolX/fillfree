import { useId } from 'react';
import { MarkedText } from '../feed/MarkedText';
import type { Start } from './letter-starts';
import { START_MARKED, START_WITH, startFromWords } from './letter-words';
import styles from './letter-starts.module.css';

/*
 * The lines a letter with no words can start with, on its sheet where they'd go: each in the
 * letter's own type, what the job asks for on the highlighter, with what it's from under it. A
 * press writes one in.
 */

export function LetterStarts({
  starts,
  onStart,
}: {
  starts: readonly Start[];
  onStart: (start: Start) => void;
}) {
  const lead = useId();
  const marked = starts.some(({ marks }) => marks.length > 0);
  return (
    <div role="group" aria-labelledby={lead} className={styles['starts']}>
      <p id={lead} className={styles['lead']}>
        {START_WITH} {marked && START_MARKED}
      </p>
      <ul className={styles['list']}>
        {starts.map((start, row) => (
          <li key={start.words}>
            <button
              type="button"
              className={styles['start']}
              onClick={() => {
                onStart(start);
              }}
            >
              <span className={styles['words']}>
                <MarkedText
                  text={start.words}
                  marks={start.marks.map((run) => ({ ...run, drawn: row + 1 }))}
                />
              </span>
              <span className={styles['from']}>{startFromWords(start.from)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
