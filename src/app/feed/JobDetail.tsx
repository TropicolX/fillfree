import { useEffect, useId, useSyncExternalStore, type Ref } from 'react';
import { sourceName } from '../../feed/names';
import { STRONG_FIT } from '../../jobs/fit/fit';
import type { Job } from '../../jobs/job';
import type { QueueItem } from '../../queue/item';
import { FitScore } from '../../ui/components/Progress';
import { ApplyAction } from './ApplyAction';
import type { FitScores } from './fit-scores';
import styles from './feed.module.css';
import { payWords, postedWords, workplaceWords } from './job-words';
import { QueueAction } from './QueueAction';

/*
 * A job opened from the Jobs list, in the list's place: where it was found, its title, who and
 * where and how it's worked, its pay and when it was posted, its fit, the ways on the row has,
 * and a link to each listing of it.
 */

/** "Northwind Freight · Ystad, Sweden · Hybrid": each where it's known. */
const metaOf = ({ company, place, workplace }: Job) =>
  [company, place, workplace && workplaceWords(workplace)].filter(Boolean).join(' · ');

/** "SEK 42,000 to SEK 48,000 a month · Posted 3 days ago": each where it's known. */
const factsOf = ({ pay, postedAt }: Job, readAt: number) =>
  [pay && payWords(pay), postedAt !== undefined && postedWords(postedAt, readAt)]
    .filter(Boolean)
    .join(' · ');

/** No scores, where there's no profile to measure against. */
const NO_SCORES = () => () => undefined;

export function JobDetail({
  job,
  scores,
  readAt,
  back,
  heading,
  find,
  queued,
  add,
}: {
  /** The job, or that it isn't in the list any more. */
  job: Job | 'gone';
  /** The jobs' fits against the profile in use; none where there's no profile to measure. */
  scores?: FitScores | undefined;
  /** When the jobs were read, which "Posted" counts back from. */
  readAt: number;
  /** The list's address, as it was searched. */
  back: string;
  /** Its title, which takes focus as it opens. */
  heading: Ref<HTMLHeadingElement>;
  find: (job: Job) => Promise<unknown>;
  queued: QueueItem['state'] | undefined;
  add: (job: Job) => Promise<unknown>;
}) {
  const named = useId();
  // Its fit, worked out here where its row wasn't drawn, as on a page opened at its address.
  useEffect(() => {
    if (job !== 'gone') void scores?.ask([job]);
  }, [scores, job]);
  useSyncExternalStore(scores?.subscribe ?? NO_SCORES, scores?.version ?? (() => 0));
  const score = job === 'gone' ? undefined : scores?.of(job.id);
  return (
    <article className={styles['detail']} aria-labelledby={named}>
      <a className={styles['back']} href={back}>
        <svg className={styles['chevron']} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M14.5 6l-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Back to jobs
      </a>
      {job === 'gone' ? (
        <div className={styles['named']}>
          <h2 id={named} ref={heading} tabIndex={-1} className={styles['detailTitle']}>
            That job isn’t here
          </h2>
          <p className={styles['detailFacts']}>It may have gone from your feed.</p>
        </div>
      ) : (
        <>
          <header className={styles['detailHeading']}>
            <div className={styles['named']}>
              <span className={styles['eyebrow']}>Found on {sourceName(job.source)}</span>
              <h2 id={named} ref={heading} tabIndex={-1} className={styles['detailTitle']}>
                {job.title}
              </h2>
              <p className={styles['detailMeta']}>{metaOf(job)}</p>
              {factsOf(job, readAt) !== '' && (
                <p className={styles['detailFacts']}>{factsOf(job, readAt)}</p>
              )}
            </div>
            {score !== undefined && <FitScore score={score} strong={score >= STRONG_FIT} />}
          </header>
          <div className={styles['detailActions']}>
            <ApplyAction job={job} find={find} look="detail" />
            <QueueAction job={job} queued={queued} add={add} look="detail" />
          </div>
          <ul className={styles['listings']}>
            {[job, ...job.alsoOn].map((listed) => (
              <li key={`${listed.source}|${listed.sourceId}`}>
                <a
                  href={listed.listing}
                  target="_blank"
                  rel="noreferrer"
                  className={styles['listing']}
                >
                  See it on {sourceName(listed.source)}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </article>
  );
}
