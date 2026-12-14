import { useContext, useState } from 'react';
import { ERRORS } from '../../errors/errors';
import { ErrorCode, ShownAt } from '../../errors/Failure';
import { whereToApply } from '../../jobs/employer-page';
import type { Job } from '../../jobs/job';
import { Button, ButtonLink } from '../../ui/components/Button';
import styles from './feed.module.css';

/*
 * A job's way to apply, in its row of the feed: a board is where a job is found, never where it's
 * applied to. Where the employer's page is known it's "Apply", to that page. Where it isn't, it's
 * looked for at the person's press, on the employers' boards, and kept with the job. Where it's
 * not there, or could be any of several, the listing is where the person goes on from, with the
 * side panel beside it. In a row it's a link in the small type; on the job's detail, where it's the
 * page's way on, it's the primary button.
 */
export function ApplyAction({
  job,
  find,
  look = 'row',
}: {
  job: Job;
  /** Looks for the job's own page on the employers' boards, and keeps what's found. */
  find: (job: Job) => Promise<unknown>;
  look?: 'row' | 'detail';
}) {
  const [finding, setFinding] = useState(false);
  const [failed, setFailed] = useState(false);
  const shown = useContext(ShownAt);
  const address = whereToApply(job);
  const goTo = (href: string, label: string, words: string) =>
    look === 'detail' ? (
      <ButtonLink variant="primary" href={href} target="_blank" rel="noreferrer" aria-label={label}>
        {words}
      </ButtonLink>
    ) : (
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className={styles['apply']}
        aria-label={label}
      >
        {words}
      </a>
    );
  if (address !== undefined) return goTo(address, `Apply: ${job.title}`, 'Apply');
  if (job.application.state !== 'unknown') {
    return goTo(job.listing, `Open the listing: ${job.title}`, 'Open the listing');
  }
  const words = finding
    ? 'Finding…'
    : failed
      ? ERRORS.boardsUnreached.words
      : 'Find where to apply';
  // Its words first, so a press by voice of what's shown finds it (WCAG 2.5.3), less the error's
  // full stop before the job.
  const label = `${words.replace(/\.$/u, '')}: ${job.title}`;
  const press = () => {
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
  };
  // A press, where the others are links, but the way on all the same, so it looks it.
  return (
    <div className={styles['way']}>
      {look === 'detail' ? (
        <Button variant="primary" isDisabled={finding} aria-label={label} onPress={press}>
          {words}
        </Button>
      ) : (
        <button
          type="button"
          className={styles['apply']}
          disabled={finding}
          aria-label={label}
          onClick={press}
        >
          {words}
        </button>
      )}
      {failed && <ErrorCode error={ERRORS.boardsUnreached} {...shown} />}
    </div>
  );
}
