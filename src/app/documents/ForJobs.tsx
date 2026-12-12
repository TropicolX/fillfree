import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../ui/components/Button';
import { hrefOf } from '../router';
import styles from './documents-page.module.css';
import { standingWords } from './tailoring-words';
import type { ForAJob } from './tailorings';

/*
 * The jobs a profile's resume is tailored to, under the Documents page's lead: each a way to its
 * own page, newest first, with how it stands. The newest few show, and the rest at a press, so the
 * resume stays near the top. Nothing where there are none.
 */

/** As many as show before the rest are asked for. */
export const NEWEST = 5;

export function ForJobs({ jobs }: { jobs: readonly ForAJob[] }) {
  const heading = useId();
  const [all, setAll] = useState(false);
  /** The first of the rest, which the keyboard goes to once they show. */
  const next = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (all) next.current?.focus();
  }, [all]);

  if (jobs.length === 0) return null;
  const shown = all ? jobs : jobs.slice(0, NEWEST);
  return (
    <section className={styles['forJobs']} aria-labelledby={heading}>
      <h2 id={heading} className={styles['heading']}>
        For a job
      </h2>
      <ul className={styles['jobs']}>
        {shown.map(({ jobId, title, company, kept }, at) => (
          <li key={jobId} className={styles['job']}>
            <p className={styles['name']}>
              <a
                href={hrefOf('documents', jobId)}
                className={styles['open']}
                ref={at === NEWEST ? next : null}
              >
                {company === '' ? title : `${title}, ${company}`}
              </a>
            </p>
            <span className={styles['standing']}>{standingWords(kept)}</span>
          </li>
        ))}
      </ul>
      {!all && jobs.length > NEWEST && (
        <div>
          <Button
            variant="link"
            onPress={() => {
              setAll(true);
            }}
          >
            Show all {jobs.length}
          </Button>
        </div>
      )}
    </section>
  );
}
