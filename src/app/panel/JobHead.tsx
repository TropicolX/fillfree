import type { ReactNode, Ref } from 'react';
import { DOT } from '../../lib/text';
import { Figures } from '../../ui/components/Figures';
import { SectionBar, Steps, type Step } from '../../ui/components/Progress';
import moment from '../../ui/components/moment.module.css';
import { overJob } from './job-named';
import styles from './job-head.module.css';

/** A section of the form as the head draws it, with how many fields it has and are left. */
export type HeadSection = Step & { fields: number; left: number };

/** How far the form is, in a few words: "7 of 17 filled", or whose it is where nothing is yet. */
function farWords(sections: readonly HeadSection[]): string {
  const fields = sections.reduce((sum, section) => sum + section.fields, 0);
  const left = sections.reduce((sum, section) => sum + section.left, 0);
  return left === fields
    ? `${String(left)} for you`
    : `${String(fields - left)} of ${String(fields)} filled`;
}

/**
 * The application's name over a form's view, or the agent's run on it: what the panel is doing and
 * the company over the job, and at its end the job's fit. While a card asks it's folded to one line,
 * the job, its company and how far the form is (DESIGN 7, "A question gets the panel's room"). The
 * heading is the one element throughout, as focus rests on it.
 */
export function JobHead({
  id,
  heading,
  doing,
  company,
  job,
  asking,
  sections,
  under,
  fit,
}: {
  id: string;
  heading: Ref<HTMLHeadingElement>;
  /** What the panel is doing, over the job: "On this page". */
  doing: string;
  company?: string | undefined;
  job: string;
  /** Whether a card asks, so the head is folded. */
  asking: boolean;
  sections: readonly HeadSection[] | undefined;
  /** What goes under the job's name: "Save this job". */
  under?: ReactNode;
  fit?: ReactNode;
}) {
  const at = company?.trim() ?? '';
  return (
    <header className={styles['head']} data-asking={asking ? '' : undefined} data-glide="job">
      <div className={styles['named']}>
        {!asking && <span className={styles['eyebrow']}>{overJob(doing, company)}</span>}
        <h1 id={id} ref={heading} tabIndex={-1} className={styles['title']}>
          {job || 'This application'}
        </h1>
        {asking && at !== '' && <span className={styles['company']}>{`${DOT}${at}`}</span>}
        {!asking && under !== undefined && <div className={styles['under']}>{under}</div>}
      </div>
      {!asking && fit}
      {/* The status line says it whole, to the ear too. */}
      {asking && sections !== undefined && (
        <span className={styles['far']} aria-hidden="true">
          <Figures words={farWords(sections)} />
        </span>
      )}
    </header>
  );
}

/**
 * The form's sections, each with its progress: a row each, or while a card asks, one bar. Rows that
 * come back as the last card goes fade in with their ticks there, not popping again.
 */
export function FormSections({
  sections,
  asking,
  cameBack,
}: {
  sections: readonly HeadSection[];
  asking: boolean;
  /** Whether a card has asked since the run, so the rows are only coming back. */
  cameBack: boolean;
}) {
  return (
    <div className={styles['sections']} data-asking={asking ? '' : undefined} data-glide="steps">
      {asking ? (
        <SectionBar steps={sections} label="The form’s sections" />
      ) : (
        <div className={cameBack ? moment['in'] : undefined}>
          <Steps steps={sections} pop={!cameBack} label="The form’s sections" />
        </div>
      )}
    </div>
  );
}
