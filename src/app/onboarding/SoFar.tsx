import { type ReactNode, useId } from 'react';
import type { ResumeSummary } from '../../resume/summary';
import { Highlighter } from '../../ui/components/Brand';
import { CountUp } from '../../ui/components/CountUp';
import { at, type Stagger } from '../../ui/components/moment';
import { DOT } from '../../lib/text';
import { countsOf, type ResumeState } from './ResumeStep';
import moment from '../../ui/components/moment.module.css';
import styles from './so-far.module.css';
import { addressOf } from './steps';

/** The steps it's beside: the resume and the ones after it, up to the practice run. */
export type SoFarStep = 'resume' | 'ai' | 'profile' | 'answers' | 'pin';

/** Each row: its label, and the step that fills it, in setup's order. */
const ROWS = [
  { label: 'Resume', step: 'resume' },
  { label: 'AI', step: 'ai' },
  { label: 'Profile', step: 'profile' },
  { label: 'Answers', step: 'answers' },
  { label: 'Toolbar', step: 'pin' },
  { label: 'Practice', step: 'practice' },
] as const;

type Row = (typeof ROWS)[number];

const COUNTED = [
  ['roles', 'role'],
  ['degrees', 'degree'],
  ['skills', 'skill'],
] as const;

/** What the read found, a part each, its noun either way: [[2, 'role', 'roles']]. */
function partsOf(counts: ResumeSummary['counts']): [number, string, string][] {
  return COUNTED.flatMap(([many, one]) => {
    const count = counts[many];
    return count > 0 ? [[count, one, many] as [number, string, string]] : [];
  });
}

/** What the read found, in words: "2 roles · 1 degree · 4 skills", or "Read" for none of them. */
function countsText(counts: ResumeSummary['counts']): string {
  const parts = partsOf(counts).map(([count, one, many]) =>
    count === 1 ? `1 ${one}` : `${String(count)} ${many}`,
  );
  return parts.length === 0 ? 'Read' : parts.join(DOT);
}

/** What's said aloud of the resume read as it goes. */
function spokenOf(resume: ResumeState): string {
  if (resume.status === 'reading') return 'Reading your resume';
  if (resume.status === 'error') return 'Couldn’t read your resume';
  if (resume.status === 'empty') return '';
  const counts = countsOf(resume.summary.counts);
  return `Resume read${counts === '' ? '' : `: ${counts}`}`;
}

/** The resume's row while it's read: its bar with the highlighter running, and, heard, that it's read. */
const reading = (
  <>
    <span className={styles['bar']} aria-hidden="true">
      <span className={styles['ink']} />
    </span>
    <span className={styles['heard']}>Reading</span>
  </>
);

/** What's to come in a row not reached yet, in its words (DESIGN 7, "So far"). */
const TO_COME: Record<Row['step'], string> = {
  resume: 'To add',
  ai: 'To pick',
  profile: 'To check',
  answers: 'To answer',
  pin: 'To pin',
  practice: 'To try',
};

const toCome = (row: Row) => <span className={styles['toCome']}>{TO_COME[row.step]}</span>;

/** Where a row stands, as its marker shows it in the panel's code. */
type RowState = 'done' | 'current' | 'upcoming';

const notNow = <span className={styles['passed']}>Not now</span>;

/**
 * What setup has given fillfree so far (SPEC 4.1), beside the title of steps 1 to 5: a short form
 * of its own, as the resume step's box is, a row each for the resume, the AI, the profile, the
 * answers, the toolbar and the practice run, whose step has its side panel here instead. A row
 * not reached holds a bar; a row done says what's there; a row passed over says "Not now". The
 * step done on this visit takes the highlighter, swept in behind its words.
 * The resume's row says the read as it goes, as the top bar's pill did: its bar with the highlighter
 * running while it's read, its counts rolling up when it's read on this step, and, from a later
 * step, a way back to step 1 when it couldn't be read. One status line says each change aloud, but
 * on step 1, where the resume's own box says it.
 *
 * On "you're set", `step` is `set`: the record whole, "Your setup", nothing to come, every row done
 * sweeping in on the highlighter one after another as the screen's moment. On the welcome, it's
 * `welcome`: "Your setup" ahead of it, no count, what each row is to have, and a row done (back on
 * the welcome after a step) as it is, with nothing sweeping, as nothing was done there.
 */
export function SoFar({
  step,
  resume,
  ai,
  answers,
  done,
  fresh,
}: {
  /** The step on screen, `set` for the record whole on "you're set", or `welcome` before it all. */
  step: SoFarStep | 'set' | 'welcome';
  resume: ResumeState;
  /** The AI in use, by its name in settings; undefined while there's none. */
  ai?: string | undefined;
  /** How many answers are saved. */
  answers: number;
  /** The steps the person finished. */
  done: readonly string[];
  /** A step finished on this visit: its words come in on the highlighter. */
  fresh?: SoFarStep | undefined;
}) {
  const title = useId();
  const recap = step === 'set';
  const ahead = step === 'welcome';
  // On the brand ground, as the card in the brand fields' slab.
  const card = recap || ahead;
  // The record whole: each done row's words sweep in after the one above's, its disc popping with
  // them, from stagger 5, once the card has risen (at 3).
  const sweepOf = (index: number) => (5 + index) as Stagger;
  // On "you're set", past every row; on the welcome, before them all.
  const here = recap ? ROWS.length : ROWS.findIndex((row) => row.step === step);
  const words = (row: Row, text: string): ReactNode => {
    if (recap) {
      return (
        <Highlighter size="label" sweepAt={sweepOf(ROWS.indexOf(row))}>
          {text}
        </Highlighter>
      );
    }
    return row.step === fresh ? (
      <Highlighter size="label" sweepAt={1}>
        {text}
      </Highlighter>
    ) : (
      text
    );
  };

  /** Whether a row has what its step gives: the resume read, an AI, the profile checked, and so on. */
  const isDone = (row: Row, index: number): boolean => {
    switch (row.step) {
      case 'resume':
        return resume.status === 'read';
      case 'ai':
        return ai !== undefined;
      case 'profile':
        return done.includes('profile');
      case 'answers':
        return answers > 0 && !(index === here && !done.includes('answers'));
      case 'pin':
        return done.includes('pin');
      case 'practice':
        return done.includes('practice');
    }
  };

  const shownOf = (row: Row, index: number): ReactNode => {
    const passed = index < here;
    switch (row.step) {
      case 'resume':
        if (card) {
          // On the welcome, as it is, with nothing sweeping or counting up: nothing was done there.
          if (resume.status === 'read') {
            const counts = countsText(resume.summary.counts);
            return recap ? words(row, counts) : counts;
          }
          if (resume.status === 'reading') return reading;
          // In the muted white, as "Not now": the card says what happened, with nothing to do.
          if (resume.status === 'error')
            return <span className={styles['passed']}>Couldn’t read it</span>;
          return recap ? notNow : toCome(row);
        }
        return resumeShown(resume, index === here ? toCome(row) : undefined);
      case 'ai':
        if (ai !== undefined) return words(row, ai);
        return passed ? notNow : toCome(row);
      case 'profile':
        if (done.includes('profile')) return words(row, 'Checked');
        return passed ? notNow : toCome(row);
      case 'answers':
        // On its own step, until it's finished, to come: the step counts them as they're saved.
        if (index === here && !done.includes('answers')) return toCome(row);
        if (answers > 0) return words(row, `${String(answers)} saved`);
        return passed || done.includes('answers') ? notNow : toCome(row);
      case 'pin':
        if (done.includes('pin')) return words(row, 'Pinned');
        return passed ? notNow : toCome(row);
      case 'practice':
        if (done.includes('practice')) return words(row, 'Tried');
        return passed ? notNow : toCome(row);
    }
  };

  /** A disc pops in as its row is done on this visit, or, in the record whole, as its words sweep. */
  const popsOf = (row: Row, index: number) => (recap ? isDone(row, index) : row.step === fresh);

  const stateOf = (row: Row, index: number): RowState =>
    isDone(row, index) ? 'done' : index === here ? 'current' : 'upcoming';
  const doneCount = ROWS.filter((row, index) => isDone(row, index)).length;

  return (
    <section
      // Beside the steps it's untitled, so the bar's "Step 2 of 6" is the one count on screen.
      {...(card ? { 'aria-labelledby': title } : { 'aria-label': 'So far' })}
      className={styles['soFar']}
      data-failed={resume.status === 'error' && step !== 'resume' && !card ? '' : undefined}
      data-card={card ? '' : undefined}
      data-ahead={ahead ? '' : undefined}
    >
      {/* The card's region is named by its title alone: the count beside it changes as rows are
          done. None on the welcome, where nothing's done yet the first time. */}
      {card && (
        <p className={styles['title']}>
          <span id={title}>Your setup</span>
          {!ahead && (
            <span className={styles['count']}>
              {String(doneCount)} of {String(ROWS.length)}
            </span>
          )}
        </p>
      )}
      <dl className={styles['rows']}>
        {ROWS.map((row, index) => (
          <div
            key={row.step}
            className={styles['row']}
            data-current={index === here ? '' : undefined}
          >
            <dt className={styles['label']}>
              {/* Its state in the panel's code: done, the step on screen, or to come. A new marker
                  for each state, so a disc done on this visit pops in as it's done. */}
              <span
                key={stateOf(row, index)}
                className={`${styles['marker'] ?? ''} ${popsOf(row, index) ? (moment['pop'] ?? '') : ''}`}
                {...(recap && isDone(row, index) ? at(sweepOf(index)) : {})}
                data-state={stateOf(row, index)}
                aria-hidden="true"
              >
                {stateOf(row, index) === 'done' && (
                  <svg viewBox="0 0 24 24" strokeWidth="3.5">
                    <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </span>
              {row.label}
            </dt>
            <dd
              className={styles['value']}
              data-status={row.step === 'resume' ? resume.status : undefined}
            >
              {shownOf(row, index)}
            </dd>
          </div>
        ))}
      </dl>
      {/* Always on the page, so a screen reader hears each change, not only what was there first;
          but on step 1, where the resume's own box says each change, and on "you're set" and the
          welcome, where nothing changes. */}
      {step !== 'resume' && !card && (
        <p role="status" className={styles['heard']}>
          {spokenOf(resume)}
        </p>
      )}
    </section>
  );
}

/**
 * The resume's row: its bar, with the highlighter running while it's read; what the read found,
 * rolling up the first time ("2 roles · 1 degree · 4 skills"); passed over, "Not now"; or the read
 * failed, and a way back to step 1 for another file. On step 1 itself, `here` is what's to come,
 * "To add", before a file; a failed read there has no way back, as the step's box has its own.
 */
function resumeShown(resume: ResumeState, here?: ReactNode): ReactNode {
  if (resume.status === 'empty') return here ?? notNow;
  if (resume.status === 'reading') return reading;
  if (resume.status === 'error' && here !== undefined) {
    return <span className={styles['failed']}>Couldn’t read it</span>;
  }
  if (resume.status === 'error') {
    return (
      <>
        <span className={styles['failed']}>Couldn’t read it</span>
        {DOT}
        {/* Named in full for a list of the page's links, away from its row. */}
        <a href={addressOf('resume')} aria-label="Try another resume">
          Try another
        </a>
      </>
    );
  }
  const parts = partsOf(resume.summary.counts);
  if (parts.length === 0) return 'Read';
  const play = resume.fresh === true;
  const counts = parts.map(([count, one, many], index) => (
    <span key={many}>
      {index > 0 && DOT}
      <CountUp to={count} play={play} startAt={1} noun={(shown) => (shown === 1 ? one : many)} />
    </span>
  ));
  // News on this step, it comes in on the highlighter as a step's reward does.
  return play ? (
    <Highlighter size="label" sweepAt={1}>
      {counts}
    </Highlighter>
  ) : (
    counts
  );
}
