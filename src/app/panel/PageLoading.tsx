import { Skeleton } from '../../ui/components/Skeleton';
import type { OpenedFor } from '../opened-for';
import head from './job-head.module.css';
import { overJob } from './job-named';
import styles from './application.module.css';

/**
 * The panel beside a job's page the tab is still loading (DESIGN 7, "The panel while a page
 * loads"): that it's waiting, where the form's status line comes, under the job's name where a
 * press of "Apply" opened the page, else the shapes of one. What the page is, and what to do on it,
 * is said only once it's there to read.
 */
export function PageLoading({ job }: { job?: OpenedFor | undefined }) {
  return (
    <div className={styles['application']}>
      {job === undefined ? (
        <div className={head['named']} aria-hidden="true">
          <Skeleton type="label" width="medium" />
          <Skeleton type="title" width="long" />
        </div>
      ) : (
        <header className={head['named']}>
          <span className={head['eyebrow']}>{overJob('Opening', job.company)}</span>
          <h1 className={head['title']}>{job.title}</h1>
        </header>
      )}
      <p role="status" className={styles['status']}>
        Waiting for this page to load…
      </p>
    </div>
  );
}
