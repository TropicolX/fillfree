import { Skeleton } from '../../ui/components/Skeleton';
import head from './job-head.module.css';
import styles from './application.module.css';

/**
 * The panel beside a job's page the tab is still loading (DESIGN 7, "The panel while a page
 * loads"): that it's waiting, where the form's status line comes, under the shapes of the job's
 * name. What the page is, and what to do on it, is said only once it's there to read.
 */
export function PageLoading() {
  return (
    <div className={styles['application']}>
      <div className={head['named']} aria-hidden="true">
        <Skeleton type="label" width="medium" />
        <Skeleton type="title" width="long" />
      </div>
      <p role="status" className={styles['status']}>
        Waiting for this page to load…
      </p>
    </div>
  );
}
