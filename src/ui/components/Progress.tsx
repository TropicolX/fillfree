import type { CSSProperties } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import moment from './moment.module.css';
import styles from './progress.module.css';

export type StepState = 'done' | 'current' | 'upcoming';

export interface Step {
  label: string;
  state: StepState;
  /** A word on what's left in it, at the row's end: "1 left". */
  note?: string;
}

/**
 * The fit score, 0 to 100: on the highlighter where it's a strong fit, and in ink with no fill
 * under that, as a weak fit on the brand's yellow would read as good news. Alone it has "Fit"
 * under it. A list's row has it smaller, muted where it's weak, over a bar of it out of 100.
 * Said as "Fit 82 of 100".
 */
export function FitScore({
  score,
  strong,
  weak = false,
  size = 'alone',
}: {
  score: number;
  /** Whether it's a strong fit, on the highlighter. */
  strong: boolean;
  /** Whether it's a weak fit, muted. */
  weak?: boolean;
  size?: 'alone' | 'row';
}) {
  const shown = Math.round(score);
  const className = [
    styles['fit'],
    size === 'row' && styles['fitRow'],
    strong && styles['strong'],
    weak && styles['weak'],
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <p className={className}>
      <VisuallyHidden>{`Fit ${String(shown)} of 100`}</VisuallyHidden>
      <span className={styles['fitNumber']} aria-hidden="true">
        {shown}
      </span>
      {size === 'row' ? (
        <span
          className={styles['fitBar']}
          style={{ '--fit': `${String(Math.min(100, Math.max(0, shown)))}%` } as CSSProperties}
          aria-hidden="true"
        />
      ) : (
        <span className={styles['fitLabel']} aria-hidden="true">
          Fit
        </span>
      )}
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

/** The most a target can be and still take a segment each: thinner ones don't read. */
const SEGMENTS_MOST = 15;

/**
 * A bar toward a target, as a head's progress and the panel's week draw it: a segment for each of
 * it, done ones filled; past 15, one bar filled to its share. It only repeats the words beside it,
 * so screen readers skip it.
 */
export function TargetBar({ done, of }: { done: number; of: number }) {
  return of <= SEGMENTS_MOST ? (
    <Segments
      states={Array.from({ length: of }, (_, index) => (index < done ? 'done' : 'upcoming'))}
    />
  ) : (
    <span
      className={styles['whole']}
      aria-hidden="true"
      style={{ '--share': `${String(Math.min(100, (done / of) * 100))}%` } as CSSProperties}
    />
  );
}

/** How much of a segment's step is done, and how much more is ready to be: shares, 0 to 1. */
export interface Share {
  done: number;
  ready: number;
}

/** A share as a segment draws it: a layer from the left, as wide as its share. */
const layer = (className: string | undefined, share: number) => (
  <span
    className={`${styles['share'] ?? ''} ${className ?? ''}`}
    style={{ '--share': String(Math.min(1, Math.max(0, share))) } as CSSProperties}
  />
);

/**
 * The segments alone, for a bar that says where things stand in words beside them. `filling` is a
 * done segment whose step has just finished: it fills from the left over the current look it had
 * (SPEC 4.1's medium moment). With `shares`, each segment shows how much of its step is done, and
 * how much more is ready to be, from the left over its own look.
 */
export function Segments({
  states,
  filling,
  shares,
}: {
  states: readonly StepState[];
  filling?: number;
  shares?: readonly Share[];
}) {
  return (
    <div className={styles['segments']} aria-hidden="true">
      {states.map((state, index) => {
        const share = shares?.[index];
        return index === filling ? (
          <span key={index} className={styles['segment']} data-state={state} data-filling="">
            <span className={`${styles['fill'] ?? ''} ${moment['fill'] ?? ''}`} />
          </span>
        ) : (
          <span key={index} className={styles['segment']} data-state={state}>
            {share !== undefined && (
              <>
                {layer(styles['shareReady'], share.done + share.ready)}
                {layer(styles['shareDone'], share.done)}
              </>
            )}
          </span>
        );
      })}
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
      {steps.map(({ label, state, note }) => (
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
          {note !== undefined && (
            <span className={styles['note']}>
              <span className={styles['state']}>, </span>
              {note}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
