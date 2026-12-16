import { type ReactNode, useId } from 'react';
import type { ResumeSummary } from '../../resume/summary';
import { Highlighter } from '../../ui/components/Brand';
import { CountUp } from '../../ui/components/CountUp';
import { DOT } from '../../lib/text';
import { countsOf, type ResumeState } from './ResumeStep';
import styles from './so-far.module.css';
import { addressOf } from './steps';

/** The steps it's beside: the ones between the resume and the practice run. */
export type SoFarStep = 'ai' | 'profile' | 'answers' | 'pin';

/** Each row: its label, and the step that fills it, in setup's order. */
const ROWS = [
  { label: 'Resume', step: 'resume' },
  { label: 'AI', step: 'ai' },
  { label: 'Profile', step: 'profile' },
  { label: 'Answers', step: 'answers' },
  { label: 'Toolbar', step: 'pin' },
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

/** What's said aloud of the resume read as it goes. */
function spokenOf(resume: ResumeState): string {
  if (resume.status === 'reading') return 'Reading your resume';
  if (resume.status === 'error') return 'Couldn’t read your resume';
  if (resume.status === 'empty') return '';
  const counts = countsOf(resume.summary.counts);
  return `Resume read${counts === '' ? '' : `: ${counts}`}`;
}

/** A row not filled yet: a bar where its words will go, and, heard, that it's to come. */
const bar = (reading = false) => (
  <>
    <span className={styles['bar']} aria-hidden="true">
      {reading && <span className={styles['ink']} />}
    </span>
    <span className={styles['heard']}>{reading ? 'Reading' : 'Not yet'}</span>
  </>
);

const notNow = <span className={styles['passed']}>Not now</span>;

/**
 * What setup has given fillfree so far (SPEC 4.1), beside the title of steps 2 to 5: a short form
 * of its own, as the resume step's box is, a row each for the resume, the AI, the profile, the
 * answers and the toolbar. A row not reached holds a bar; a row done says what's there; a row passed
 * over says "Not now". The step done on this visit takes the highlighter, swept in behind its words.
 * The resume's row says the read as it goes, as the top bar's pill did: its bar with the highlighter
 * running while it's read, its counts rolling up when it's read on this step, and a way back to
 * step 1 when it couldn't be read. One status line says each change aloud.
 */
export function SoFar({
  step,
  resume,
  ai,
  answers,
  done,
  fresh,
}: {
  /** The step on screen. */
  step: SoFarStep;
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
  const here = ROWS.findIndex((row) => row.step === step);
  const words = (row: Row, text: string): ReactNode =>
    row.step === fresh ? (
      <Highlighter size="label" sweepAt={1}>
        {text}
      </Highlighter>
    ) : (
      text
    );

  const shownOf = (row: Row, index: number): ReactNode => {
    const passed = index < here;
    switch (row.step) {
      case 'resume':
        return resumeShown(resume);
      case 'ai':
        if (ai !== undefined) return words(row, ai);
        return passed ? notNow : bar();
      case 'profile':
        if (done.includes('profile')) return words(row, 'Checked');
        return passed ? notNow : bar();
      case 'answers':
        // On its own step, until it's finished, its bar: the step counts them as they're saved.
        if (index === here && !done.includes('answers')) return bar();
        if (answers > 0) return words(row, `${String(answers)} saved`);
        return passed || done.includes('answers') ? notNow : bar();
      case 'pin':
        if (done.includes('pin')) return words(row, 'Pinned');
        return passed ? notNow : bar();
    }
  };

  return (
    <section aria-labelledby={title} className={styles['soFar']} data-resume={resume.status}>
      <p id={title} className={styles['title']}>
        So far
      </p>
      <dl className={styles['rows']}>
        {ROWS.map((row, index) => (
          <div
            key={row.step}
            className={styles['row']}
            data-current={index === here ? '' : undefined}
          >
            <dt className={styles['label']}>{row.label}</dt>
            <dd
              className={styles['value']}
              data-status={row.step === 'resume' ? resume.status : undefined}
            >
              {shownOf(row, index)}
            </dd>
          </div>
        ))}
      </dl>
      {/* Always on the page, so a screen reader hears each change, not only what was there first. */}
      <p role="status" className={styles['heard']}>
        {spokenOf(resume)}
      </p>
    </section>
  );
}

/**
 * The resume's row: its bar, with the highlighter running while it's read; what the read found,
 * rolling up the first time ("2 roles · 1 degree · 4 skills"); passed over, "Not now"; or the read
 * failed, and a way back to step 1 for another file.
 */
function resumeShown(resume: ResumeState): ReactNode {
  if (resume.status === 'empty') return notNow;
  if (resume.status === 'reading') return bar(true);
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
