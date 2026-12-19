import type { Job } from '../../jobs/job';
import { Back } from '../Back';
import feed from '../feed/feed.module.css';
import { useThingTitle } from '../PageHead';
import { hrefOf } from '../router';
import styles from './documents-page.module.css';
import { DOT } from '../../lib/text';

/* What a job's pages on the Documents page share: the job named, and its absence. */

/** The job named as its detail names it, under what the page is of it: "Your resume for". */
export function JobNamed({ of, job }: { of: string; job: Job }) {
  const titled = useThingTitle();
  return (
    <header className={feed['named']}>
      <span className={feed['eyebrow']}>{of}</span>
      <h2 ref={titled} tabIndex={-1} className={feed['detailTitle']}>
        {job.title}
      </h2>
      <p className={feed['detailMeta']}>{[job.company, job.place].filter(Boolean).join(DOT)}</p>
    </header>
  );
}

/** A job that's gone from the feed, with the way back to Documents. */
export function JobGone() {
  const titled = useThingTitle();
  return (
    <div className={styles['page']}>
      <Back to={hrefOf('documents')}>Back to Documents</Back>
      <div className={feed['named']}>
        <h2 ref={titled} tabIndex={-1} className={feed['detailTitle']}>
          That job isn’t here
        </h2>
        <p className={feed['detailFacts']}>It may have gone from your feed.</p>
      </div>
    </div>
  );
}
