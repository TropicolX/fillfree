import type { Job } from '../../jobs/job';
import feed from '../feed/feed.module.css';
import { hrefOf } from '../router';
import styles from './documents-page.module.css';

/* What a job's pages on the Documents page share: the way back, the job named, and its absence. */

/** A link back, with its chevron, as the job's detail has. */
export function Back({ to, children }: { to: string; children: string }) {
  return (
    <a className={feed['back']} href={to}>
      <svg className={feed['chevron']} viewBox="0 0 24 24" aria-hidden="true">
        <path d="M14.5 6l-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {children}
    </a>
  );
}

/** The job named as its detail names it, under what the page is of it: "Your resume for". */
export function JobNamed({ of, job }: { of: string; job: Job }) {
  return (
    <header className={feed['named']}>
      <span className={feed['eyebrow']}>{of}</span>
      <h2 className={feed['detailTitle']}>{job.title}</h2>
      <p className={feed['detailMeta']}>{[job.company, job.place].filter(Boolean).join(' · ')}</p>
    </header>
  );
}

/** A job that's gone from the feed, with the way back to Documents. */
export function JobGone() {
  return (
    <div className={styles['page']}>
      <Back to={hrefOf('documents')}>Back to Documents</Back>
      <div className={feed['named']}>
        <h2 className={feed['detailTitle']}>That job isn’t here</h2>
        <p className={feed['detailFacts']}>It may have gone from your feed.</p>
      </div>
    </div>
  );
}
