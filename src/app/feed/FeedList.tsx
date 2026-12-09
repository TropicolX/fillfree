import { useRef, useState } from 'react';
import { sourceName } from '../../feed/names';
import type { Job } from '../../jobs/job';
import type { QueueItem } from '../../queue/item';
import { ApplyAction } from './ApplyAction';
import { QueueAction } from './QueueAction';
import styles from './feed.module.css';
import { useWindowed } from './window';

/*
 * The feed's jobs as a list (SPEC 4.3): the job, who and where, each source it's on
 * with a link back to its listing there (as some sources' terms ask), and "New" on those first
 * kept since the person last looked. Only the rows near the screen are drawn.
 */

/** A row's height, in pixels, as the tokens set it, so the list can tell where each row is. */
function rowHeight(): number {
  const set = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--feed-row'),
  );
  return Number.isFinite(set) && set > 0 ? set : 96;
}

export function FeedList({
  jobs,
  since,
  find,
  queued,
  add,
}: {
  jobs: readonly Job[];
  since: number;
  /** Looks for a job's own page on the employers' boards, and keeps what's found. */
  find: (job: Job) => Promise<unknown>;
  /** Where each job's application stands in the queue, by the job's ID, if it's there. */
  queued: ReadonlyMap<string, QueueItem['state']>;
  /** Adds a job's application to the end of the queue. */
  add: (job: Job) => Promise<unknown>;
}) {
  const list = useRef<HTMLOListElement>(null);
  // Read once, as the list first draws: the tokens don't change under it.
  const [height] = useState(rowHeight);
  const { from, to } = useWindowed(list, jobs.length, height);
  return (
    <ol
      ref={list}
      className={styles['list']}
      aria-label="Jobs"
      style={{ height: jobs.length * height }}
    >
      {jobs.slice(from, to).map((job, at) => {
        const index = from + at;
        return (
          <li
            key={job.id}
            className={styles['row']}
            style={{ top: index * height }}
            aria-setsize={jobs.length}
            aria-posinset={index + 1}
          >
            <div className={styles['job']}>
              <p className={styles['title']}>
                {job.createdAt > since && <span className={styles['new']}>New</span>}
                {job.title}
              </p>
              <p className={styles['meta']}>
                {job.place === '' ? job.company : `${job.company} · ${job.place}`}
              </p>
            </div>
            <div className={styles['ways']}>
              <div className={styles['actions']}>
                <ApplyAction job={job} find={find} />
                <QueueAction job={job} queued={queued.get(job.id)} add={add} />
              </div>
              <p className={styles['sources']}>
                {[job, ...job.alsoOn].map((listed) => (
                  <a
                    key={`${listed.source}|${listed.sourceId}`}
                    href={listed.listing}
                    target="_blank"
                    rel="noreferrer"
                    className={styles['source']}
                  >
                    {sourceName(listed.source)}
                  </a>
                ))}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
