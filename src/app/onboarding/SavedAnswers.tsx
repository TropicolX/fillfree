import { Button as AriaButton } from 'react-aria-components';
import {
  answerWords,
  countryName,
  questionOf,
  standingKey,
  type Standing,
} from '../../bank/standing';
import { at, LAST_STAGGER, type Stagger } from '../../ui/components/moment';
import moment from '../../ui/components/moment.module.css';
import styles from './answer-once.module.css';

/*
 * The answers saved on onboarding's "answer once" step (SPEC 4.1, step 5), listed beside its card
 * with their count: each a row, with its card brought back to change it.
 */

/** What a saved answer's row and its "saved" line call it: "Work in Kenya", "Start date". */
export const labelOf = (standing: Standing) =>
  questionOf(standing.topic, standing.topic === 'work' ? standing.country : undefined).label;

/**
 * A saved row's label: a country's own name for a country they can work in ("Norway · No
 * sponsorship needed"), the sponsorship answer saying what it's about, so the row stays one line;
 * the question's label for the rest. Said aloud, it's the label in full.
 */
const rowLabelOf = (standing: Standing) =>
  standing.topic === 'work'
    ? countryName(standing.country).replace(/^the /, '')
    : labelOf(standing);

/** The `index`th of several things landing at once, a stagger after the one before. */
const nth = (first: number, index: number) => Math.min(first + index, LAST_STAGGER) as Stagger;

export function SavedAnswers({
  count,
  landed,
  shown,
  onChange,
}: {
  /** "3 of 7": how many are saved, of what the list can hold. */
  count: string;
  /** The answer just saved, as it lands: the count it turns over from, and its fresh rows. */
  landed: { count: string; fresh: readonly string[] } | undefined;
  /** The saved answers, in the list's order. */
  shown: readonly Standing[];
  /** Brings a saved answer's card back, to change what was said. */
  onChange: (standing: Standing) => void;
}) {
  return (
    <section className={styles['savedGroup']} aria-labelledby="saved-answers">
      <h2 id="saved-answers" className={styles['count']}>
        Saved ·{' '}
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
          count
        )}
      </h2>
      {shown.length > 0 && (
        <ul className={styles['list']}>
          {shown.map((each) => {
            // Which of the rows just saved it is, if it's one: each drops in after the last.
            const order = landed?.fresh.indexOf(standingKey(each)) ?? -1;
            const fresh = order >= 0;
            // Just saved, it turns in place, where its question was, as the pick fills:
            // its check pops and its answer comes in, so the list never opens a gap.
            return (
              <li key={standingKey(each)} className={styles['row']}>
                <svg
                  className={`${styles['check'] ?? ''} ${fresh ? (moment['pop'] ?? '') : ''}`}
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  {...(fresh ? at(nth(1, order)) : {})}
                >
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
                <span>
                  {rowLabelOf(each)}
                  <span
                    className={fresh ? moment['in'] : undefined}
                    {...(fresh ? at(nth(2, order)) : {})}
                  >
                    {' · '}
                    <strong>{answerWords(each)}</strong>
                  </span>
                </span>
                {/* Its card back, to change what was said: a press saves at once, so a
                    slip is put right here. Ethnicity has no card of its own. */}
                {each.topic !== 'ethnicity' && (
                  <AriaButton
                    className={styles['change']}
                    aria-label={`Change ${labelOf(each)}`}
                    onPress={() => {
                      onChange(each);
                    }}
                  >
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
      )}
    </section>
  );
}
