import type { ResumeSummary } from '../../resume/summary';
import { CountUp } from '../../ui/components/CountUp';
import { at } from '../../ui/components/moment';
import moment from '../../ui/components/moment.module.css';
import styles from './resume-news.module.css';
import { countsOf, type ResumeState } from './ResumeStep';
import { addressOf } from './steps';
import { DOT } from '../../lib/text';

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

const checkIcon = (
  <svg
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="3"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

/**
 * How the resume read went, in the top bar of the step after it (SPEC 4.1): the person goes on
 * while it's read, and the result arrives where they are. Read: "resume read · 2 roles · 1 degree
 * · 4 skills", the first time with the check popping as the pill comes in and the numbers rolling
 * up with it, each saying its noun for the number it shows ("1 role", then "2 roles"). Still
 * reading, or couldn't read it, it says so, with a way back. One status line says each change
 * aloud.
 */
export function ResumeNews({ state }: { state: ResumeState }) {
  if (state.status === 'empty') return null;
  const play = state.status === 'read' && state.fresh === true;
  const parts = state.status === 'read' ? partsOf(state.summary.counts) : [];
  const spoken =
    state.status === 'reading'
      ? 'Reading your resume'
      : state.status === 'error'
        ? "Couldn't read your resume"
        : `Resume read${parts.length === 0 ? '' : `: ${countsOf(state.summary.counts)}`}`;
  return (
    <span
      className={`${styles['news'] ?? ''} ${play ? (moment['up'] ?? '') : ''}`}
      data-status={state.status}
      {...at(1)}
    >
      {state.status === 'read' && (
        <span
          className={`${styles['check'] ?? ''} ${play ? (moment['pop'] ?? '') : ''}`}
          {...at(1)}
        >
          {checkIcon}
        </span>
      )}
      {state.status === 'read' && (
        <span aria-hidden="true" className={styles['words']}>
          <span>
            Resume read
            <span className={styles['detail']}>
              {parts.map(([count, one, many]) => (
                <span key={many}>
                  {DOT}
                  <CountUp
                    to={count}
                    play={play}
                    startAt={1}
                    noun={(shown) => (shown === 1 ? one : many)}
                  />
                </span>
              ))}
            </span>
          </span>
          {/* The words it ends on, drawn the same and unseen, so the pill keeps their room and
              holds still as the counts roll up and their nouns turn plural. */}
          <span className={styles['room']}>
            Resume read
            <span className={styles['detail']}>
              {parts.map(([count, one, many]) => (
                <span key={many}>
                  {DOT}
                  <CountUp
                    to={count}
                    play={false}
                    startAt={0}
                    noun={(shown) => (shown === 1 ? one : many)}
                  />
                </span>
              ))}
            </span>
          </span>
        </span>
      )}
      {state.status === 'reading' && <span aria-hidden="true">{spoken}</span>}
      {state.status === 'error' && (
        <>
          <span className={styles['label']} aria-hidden="true">
            Couldn&apos;t read that file{DOT}
          </span>
          <a href={addressOf('resume')}>Try another resume</a>
        </>
      )}
      <span role="status" className={styles['spoken']}>
        {spoken}
      </span>
    </span>
  );
}
