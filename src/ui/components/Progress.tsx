import moment from './moment.module.css';
import styles from './progress.module.css';

export type StepState = 'done' | 'current' | 'upcoming';

export interface Step {
  label: string;
  state: StepState;
}

/** The fit score, 0 to 100, on the highlighter, with "Fit" under it. */
export function FitScore({ score }: { score: number }) {
  return (
    <p className={styles['fit']}>
      <span className={styles['fitNumber']}>{Math.round(score)}</span>
      <span className={styles['fitLabel']}>Fit</span>
    </p>
  );
}

/**
 * Where a run is: a status line in words, then one segment per section. The segments only repeat
 * what the line says, so screen readers skip them.
 */
export function Progress({
  headline,
  detail,
  segments,
}: {
  /** A short read on how it's going ("Halfway there."). */
  headline: string;
  /** The count, in words ("3 of 5 questions answered."). */
  detail: string;
  segments: readonly StepState[];
}) {
  return (
    <div className={styles['progress']}>
      <p className={styles['status']}>
        <strong>{headline}</strong> {detail}
      </p>
      <Segments states={segments} />
    </div>
  );
}

/**
 * The segments alone, for a bar that says where things stand in words beside them. `filling` is a
 * done segment whose step has just finished: it fills from the left over the current look it had
 * (SPEC 4.1's medium moment).
 */
export function Segments({ states, filling }: { states: readonly StepState[]; filling?: number }) {
  return (
    <div className={styles['segments']} aria-hidden="true">
      {states.map((state, index) =>
        index === filling ? (
          <span key={index} className={styles['segment']} data-state={state} data-filling="">
            <span className={`${styles['fill'] ?? ''} ${moment['fill'] ?? ''}`} />
          </span>
        ) : (
          <span key={index} className={styles['segment']} data-state={state} />
        ),
      )}
    </div>
  );
}

const STATE_WORDS: Record<StepState, string> = {
  done: 'done',
  current: 'now',
  upcoming: 'to do',
};

/**
 * The sections of a run, each saying its state in words as well as by its marker. With `pop`, for
 * a run the person is watching, a step's checked disc pops in whole as it's done (SPEC 4.1's
 * moments).
 */
export function Steps({
  steps,
  pop = false,
  label,
}: {
  steps: readonly Step[];
  pop?: boolean;
  /** What the list is, for screen readers, where the panel has more than one. */
  label?: string;
}) {
  return (
    <ol className={styles['steps']} aria-label={label}>
      {steps.map(({ label, state }) => (
        <li
          key={label}
          className={styles['step']}
          data-state={state}
          aria-current={state === 'current' ? 'step' : undefined}
        >
          {/* A new marker for each state, so a check that pops does so as the step is done. */}
          <span
            key={state}
            className={`${styles['marker'] ?? ''} ${pop && state === 'done' ? (moment['pop'] ?? '') : ''}`}
            aria-hidden="true"
          >
            {state === 'done' && (
              <svg className={styles['check']} viewBox="0 0 24 24" strokeWidth="3">
                <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
            {state === 'current' && <span className={styles['dot']} />}
          </span>
          <span>
            {label}
            <span className={styles['state']}>, {STATE_WORDS[state]}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
