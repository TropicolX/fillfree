import { useEffect, useId, useRef, useState } from 'react';
import { ERRORS } from '../../errors/errors';
import { Trouble } from '../../errors/Trouble';
import { Button } from '../../ui/components/Button';
import { hrefOf } from '../router';
import styles from './documents-page.module.css';
import type { JobRow } from './job-rows';
import { standingWords } from './tailoring-words';
import { DOT } from '../../lib/text';

/*
 * The jobs a profile has a resume tailored to or a cover letter written for, under the Documents
 * page's lead: each a way to its own page, newest first, with how its resume stands and whether
 * there's a letter ("5 of 7 changes in use · Cover letter"). A job with only a letter opens it.
 * The newest few show, and the rest at a press, which folds them again ("Show fewer"), so the
 * resume stays near the top. Nothing where there are none.
 */

/** As many as show before the rest are asked for. */
export const NEWEST = 5;

export function ForJobs({ jobs }: { jobs: readonly JobRow[] | 'unread' }) {
  const heading = useId();
  const [all, setAll] = useState(false);
  /** The first of the rest, which the keyboard goes to once they show. */
  const next = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (all) next.current?.focus();
  }, [all]);

  if (jobs === 'unread') return <Trouble error={ERRORS.forJobsUnread} step="documents" />;
  if (jobs.length === 0) return null;
  const shown = all ? jobs : jobs.slice(0, NEWEST);
  return (
    <section className={styles['forJobs']} aria-labelledby={heading}>
      <h2 id={heading} className={styles['heading']}>
        For a job
      </h2>
      <ul className={styles['jobs']}>
        {shown.map(({ jobId, title, company, resume, letter }, at) => {
          const name = company === '' ? title : `${title}, ${company}`;
          const toLetter = hrefOf('documents', jobId, 'letter');
          return (
            <li key={jobId} className={styles['job']}>
              <p className={styles['name']}>
                <a
                  href={resume === undefined ? toLetter : hrefOf('documents', jobId)}
                  className={styles['open']}
                  ref={at === NEWEST ? next : null}
                >
                  {name}
                </a>
              </p>
              <span className={styles['standing']}>
                {resume === undefined ? 'Cover letter' : standingWords(resume.kept)}
                {resume !== undefined && letter && (
                  <>
                    {DOT}
                    <a
                      href={toLetter}
                      className={styles['letter']}
                      aria-label={`Cover letter for ${name}`}
                    >
                      Cover letter
                    </a>
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {jobs.length > NEWEST && (
        <div>
          <Button
            variant="link"
            onPress={() => {
              setAll(!all);
            }}
          >
            {all ? 'Show fewer' : `Show all ${String(jobs.length)}`}
          </Button>
        </div>
      )}
    </section>
  );
}
