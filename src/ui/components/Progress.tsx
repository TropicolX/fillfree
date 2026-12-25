import { useState, type CSSProperties } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import moment from './moment.module.css';
import styles from './progress.module.css';
import { Figures } from './Figures';

export type StepState = 'done' | 'current' | 'upcoming';

export interface Step {
  label: string;
  state: StepState;
  /** A word on what's left in it, at the row's end: "1 left". */
  note?: string;
  /**
   * A form's section: the share of its fields done, and the share left that no run will fill,
   * the person's, 0 to 1. With them its marker is a ring filling with them.
   */
  done?: number;
  theirsShare?: number;
}

/**
 * The fit score, 0 to 100: on the highlighter where it's a strong fit, and in ink with no fill
 * under that, as a weak fit on the brand's yellow would read as good news. Alone it has "Fit"
 * under it. A list's row has it smaller, muted where it's weak, over a bar of it out of 100, and the
 * best job's card at the size it has alone, over its bar. A thing's head has it in a tile over its bar, the tile on the highlighter where it's a strong fit
 * and white under that (DESIGN 7, "A thing's head").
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
  /**
   * Alone with "Fit" under it; over its bar, in a list's row and larger on its best job's card; or a
   * tile over its bar on a head.
   */
  size?: 'alone' | 'row' | 'best' | 'head';
}) {
  const shown = Math.round(score);
  const className = [
    styles['fit'],
    size === 'row' && styles['fitRow'],
    size === 'best' && styles['fitBest'],
    size === 'head' && styles['fitHead'],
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
      {size !== 'alone' ? (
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
 * it, done ones filled; past 15, one bar filled to its share. `filling` is a done segment just
 * come, or several, which fill from the left, as `Segments` has it. It only repeats the words
 * beside it, so screen readers skip it.
 */
export function TargetBar({ done, of, filling }: { done: number; of: number; filling?: Filling }) {
  return of <= SEGMENTS_MOST ? (
    <Segments
      states={Array.from({ length: of }, (_, index) => (index < done ? 'done' : 'upcoming'))}
      {...(filling === undefined ? {} : { filling })}
    />
  ) : (
    <span
      className={styles['whole']}
      aria-hidden="true"
      style={{ '--share': `${String(Math.min(100, (done / of) * 100))}%` } as CSSProperties}
    />
  );
}

/**
 * The segment a count of things done fills as it rises while it's on screen, from the left
 * (`--moment-segment`): none as it's first drawn, as it was already so, and none once it falls, as
 * one undone empties at once (DESIGN 7, "Progress moves where it's seen").
 */
export function useFilling(done: number | undefined): number | undefined {
  const [had, setHad] = useState(done);
  const [filling, setFilling] = useState<number>();
  if (done !== had) {
    setFilling(had !== undefined && done !== undefined && done > had ? done - 1 : undefined);
    setHad(done);
  }
  return filling;
}

/** The segment just done, or each of several, in turn. */
type Filling = number | readonly number[];

/**
 * The segments alone, for a bar that says where things stand in words beside them. `filling` is a
 * done segment whose step has just finished: it fills from the left over the current look it had
 * (SPEC 4.1's medium moment). Several fill one after another.
 */
export function Segments({ states, filling }: { states: readonly StepState[]; filling?: Filling }) {
  const turns = typeof filling === 'number' ? [filling] : (filling ?? []);
  return (
    <div className={styles['segments']} aria-hidden="true">
      {states.map((state, index) => {
        const turn = turns.indexOf(index);
        return turn === -1 ? (
          <span key={index} className={styles['segment']} data-state={state} />
        ) : (
          <span key={index} className={styles['segment']} data-state={state} data-filling="">
            <span
              className={`${styles['fill'] ?? ''} ${moment['fill'] ?? ''}`}
              {...(turn > 0 && { 'data-at': turn })}
            />
          </span>
        );
      })}
    </div>
  );
}

/** A share as an arc of the ring: so much of its length, starting so far round. */
const arc = (share: number, from = 0): CSSProperties => {
  const length = Math.min(100, Math.max(0, share * 100));
  return { strokeDasharray: `${String(length)} 100`, strokeDashoffset: String(-from * 100) };
};

/**
 * A form section's marker, as its progress (DESIGN 7, "The form's steps carry its progress"): an
 * empty ring, its fields done as an arc of the done colour from the top, then the person's as an
 * arc of the highlighter.
 */
function Ring({ done, theirs }: { done: number; theirs: number }) {
  return (
    <svg className={styles['ring']} viewBox="0 0 22 22" aria-hidden="true">
      <circle className={styles['track']} cx="11" cy="11" r="9.5" pathLength="100" />
      <circle
        className={styles['arcTheirs']}
        cx="11"
        cy="11"
        r="9.5"
        pathLength="100"
        style={arc(theirs, done)}
      />
      <circle
        className={styles['arcDone']}
        cx="11"
        cy="11"
        r="9.5"
        pathLength="100"
        style={arc(done)}
      />
    </svg>
  );
}

const STATE_WORDS: Record<StepState, string> = {
  done: 'done',
  current: 'now',
  upcoming: 'to do',
};

/**
 * The sections of a run on one line, while a card asks (DESIGN 7, "A question gets the panel's
 * room"): the same list as `Steps`, each a part of one bar as wide as its share of the form's
 * fields, its fields done in the done colour from the left, then the person's on the highlighter.
 * What a row says in words, each part says to a screen reader.
 */
export function SectionBar({
  steps,
  label,
}: {
  steps: readonly (Step & { fields: number })[];
  label: string;
}) {
  return (
    <ol className={styles['bar']} aria-label={label}>
      {steps.map(({ label, state, note, done = 0, theirsShare = 0, fields }) => (
        <li
          key={label}
          className={styles['part']}
          style={
            {
              '--fields': String(fields),
              '--done-to': `${String(done * 100)}%`,
              '--theirs-to': `${String((done + theirsShare) * 100)}%`,
            } as CSSProperties
          }
          aria-current={state === 'current' ? 'step' : undefined}
        >
          <span className={styles['partTheirs']} aria-hidden="true" />
          <span className={styles['partDone']} aria-hidden="true" />
          <span className={styles['state']}>
            {[label, STATE_WORDS[state], ...(note === undefined ? [] : [note])].join(', ')}
          </span>
        </li>
      ))}
    </ol>
  );
}

/**
 * A step's marker: its number while it's to come (its list counts `step`), the highlighter's while
 * it's now, a check once done, which pops in whole with `pop`. Drawn alone: its row says its state.
 */
export function StepMarker({ state, pop = false }: { state: StepState; pop?: boolean }) {
  return (
    <span
      className={`${styles['marker'] ?? ''} ${pop && state === 'done' ? (moment['pop'] ?? '') : ''}`}
      data-mark={state}
      aria-hidden="true"
    >
      {state === 'done' && (
        <svg className={styles['check']} viewBox="0 0 24 24" strokeWidth="3">
          <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
      {state === 'current' && <span className={styles['dot']} />}
    </span>
  );
}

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
      {steps.map(({ label, state, note, done, theirsShare }) => (
        <li
          key={label}
          className={styles['step']}
          data-state={state}
          data-ring={done === undefined ? undefined : ''}
          aria-current={state === 'current' ? 'step' : undefined}
        >
          {/* A new marker for each state, so a check that pops does so as the step is done; but
              one ring until then, so its arcs go on growing, or running back, as its state turns. */}
          {state !== 'done' && done !== undefined ? (
            <span key="ring" className={styles['marker']} aria-hidden="true">
              <Ring done={done} theirs={theirsShare ?? 0} />
            </span>
          ) : (
            <StepMarker key={state} state={state} pop={pop} />
          )}
          <span>
            {label}
            <span className={styles['state']}>, {STATE_WORDS[state]}</span>
          </span>
          {note !== undefined && (
            <span className={styles['note']}>
              <span className={styles['state']}>, </span>
              <Figures words={note} />
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
