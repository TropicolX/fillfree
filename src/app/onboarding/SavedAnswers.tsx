import { Button as AriaButton, VisuallyHidden } from 'react-aria-components';
import { at, LAST_STAGGER, type Stagger } from '../../ui/components/moment';
import moment from '../../ui/components/moment.module.css';
import { Stamp } from '../../ui/components/Stamp';
import styles from './saved-answers.module.css';

/** One line of the sheet: what it's about, and what they've said to it so far. */
export interface SavedRow {
  key: string;
  label: string;
  /** What they said, in words. */
  says?: string | undefined;
  /** Whether it's left for a form to ask. */
  isLeft?: boolean;
}

/** The `index`th of several things landing at once, a stagger after the one before. */
const nth = (first: number, index: number) => Math.min(first + index, LAST_STAGGER) as Stagger;

/**
 * “Saved answers, 4 of 13”: the sheet that lies over their own paper on “your answers” (DESIGN.md
 * section 7, "Setup on their own paper"). A line to each question from the start, blank until it's
 * answered, so an answer lands where its question was and the sheet never grows under them. The
 * line the step asks now is on the highlighter. A press on an answered line, or on one left for a
 * form, brings its question back. White in both themes, as paper is.
 */
export function SavedAnswers({
  rows,
  asked,
  isArriving,
  landed,
  stamped,
  onChange,
}: {
  rows: readonly SavedRow[];
  /** The lines the step asks now, by their keys. */
  asked: readonly string[];
  /** Whether what's asked now is still coming in, so its line lights as it does. */
  isArriving: boolean;
  /** The answer just saved, as it lands: the count it turns over from, and its fresh lines. */
  landed: { count: string; fresh: readonly string[] } | undefined;
  /** The stamp, once nothing's left to ask: landing where that was just now, or there already. */
  stamped: 'now' | 'before' | undefined;
  onChange: (key: string) => void;
}) {
  const count = countOf(rows);
  return (
    <section className={styles['sheet']} data-theme="light" aria-labelledby="saved-answers">
      <h2 id="saved-answers" className={styles['head']}>
        <span>Saved answers</span>{' '}
        {landed !== undefined && landed.count !== count ? (
          <span key={`${landed.count} ${count}`} className={styles['turn']}>
            <span aria-hidden="true" className={moment['out']} {...at(4)}>
              {landed.count}
            </span>
            <span className={moment['in']} {...at(5)}>
              {count}
            </span>
          </span>
        ) : (
          <span>{count}</span>
        )}
      </h2>
      <ul className={styles['rows']}>
        {rows.map(({ key, label, says, isLeft = false }) => {
          // Which of the lines just saved it is, if it's one: each is written after the last.
          const order = landed?.fresh.indexOf(key) ?? -1;
          const isAsked = asked.includes(key);
          return (
            <li
              key={key}
              className={styles['row']}
              data-line={key}
              data-asked={isAsked ? (isArriving ? 'soon' : 'now') : undefined}
              aria-current={isAsked ? 'step' : undefined}
            >
              <span className={styles['label']}>{label}</span>{' '}
              <span className={styles['field']}>
                {says !== undefined ? (
                  <strong
                    className={order < 0 ? undefined : styles['lands']}
                    title={says}
                    {...(order < 0 ? {} : at(nth(2, order)))}
                  >
                    {says}
                  </strong>
                ) : isLeft ? (
                  <span className={styles['later']}>Ask me</span>
                ) : (
                  <span className={styles['blank']}>
                    <VisuallyHidden>Not answered yet</VisuallyHidden>
                  </span>
                )}
              </span>
              {(says !== undefined || isLeft) && (
                <AriaButton
                  className={styles['change']}
                  aria-label={says === undefined ? `Answer ${label}` : `Change ${label}`}
                  onPress={() => {
                    onChange(key);
                  }}
                >
                  <span className={styles['whole']} />
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 20h4L18.5 9.5a2.1 2.1 0 0 0-4-4L4 16z" />
                    <path d="M13.5 6.5l4 4" />
                  </svg>
                </AriaButton>
              )}
            </li>
          );
        })}
      </ul>
      {stamped !== undefined && (
        <Stamp className={styles['stamp']} isStill={stamped === 'before'} startAt={2} />
      )}
    </section>
  );
}

/** How many of the sheet's lines are answered, of how many: "4 of 13". */
export const countOf = (rows: readonly SavedRow[]) =>
  `${String(rows.filter(({ says }) => says !== undefined).length)} of ${String(rows.length)}`;
