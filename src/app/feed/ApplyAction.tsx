import { useContext, useState } from 'react';
import { ERRORS } from '../../errors/errors';
import { ErrorCode, ShownAt } from '../../errors/Failure';
import { whereToApply } from '../../jobs/employer-page';
import type { Job } from '../../jobs/job';
import styles from './feed.module.css';

/*
 * A job's way to apply, in its row of the feed: a board is where a job is found, never where it's
 * applied to. Where the employer's page is known it's "Apply", to that page. Where it isn't, it's
 * looked for at the person's press, on the employers' boards, and kept with the job. Where it's
 * not there, or could be any of several, the listing is where the person goes on from, with the
 * side panel beside it.
 */
export function ApplyAction({
  job,
  find,
}: {
  job: Job;
  /** Looks for the job's own page on the employers' boards, and keeps what's found. */
  find: (job: Job) => Promise<unknown>;
}) {
  const [finding, setFinding] = useState(false);
  const [failed, setFailed] = useState(false);
  const shown = useContext(ShownAt);
  const address = whereToApply(job);
  if (address !== undefined) {
    return (
      <a
        href={address}
        target="_blank"
        rel="noreferrer"
        className={styles['apply']}
        aria-label={`Apply: ${job.title}`}
      >
        Apply
      </a>
    );
  }
  if (job.application.state !== 'unknown') {
    return (
      <a
        href={job.listing}
        target="_blank"
        rel="noreferrer"
        className={styles['apply']}
        aria-label={`Open the listing: ${job.title}`}
      >
        Open the listing
      </a>
    );
  }
  // A press, where the others are links, but the row's one way on all the same, so it looks it.
  return (
    <div className={styles['way']}>
      <button
        type="button"
        className={styles['apply']}
        disabled={finding}
        aria-label={`${failed ? 'Try again to find' : 'Find'} where to apply: ${job.title}`}
        onClick={() => {
          setFinding(true);
          setFailed(false);
          // Where the boards couldn't be reached, nothing's kept, and it says so to try again.
          void find(job)
            .catch(() => {
              setFailed(true);
            })
            .finally(() => {
              setFinding(false);
            });
        }}
      >
        {finding ? 'Finding…' : failed ? ERRORS.boardsUnreached.words : 'Find where to apply'}
      </button>
      {failed && <ErrorCode error={ERRORS.boardsUnreached} {...shown} />}
    </div>
  );
}
