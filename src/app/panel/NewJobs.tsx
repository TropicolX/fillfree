import { useContext, useId, useSyncExternalStore } from 'react';
import { DashboardAddress } from '../../errors/Failure';
import { DOT } from '../../lib/text';
import { ButtonLink } from '../../ui/components/Button';
import type { Live } from '../live';
import { CHANGE_FEED, hrefOf } from '../router';
import { newJobsOf, type Kept } from './new-jobs';
import type { Search } from './search-glance';
import styles from './your-search.module.css';

/*
 * New jobs under the search, with the panel away from a job (DESIGN 7, "New jobs in the panel,
 * away from a job"): the last kept since the person looked at the Jobs page, each opening the
 * job's page in the dashboard, then how many more there are there.
 */

export function NewJobs({
  kept,
  search,
}: {
  /** The jobs kept since the last look (`keptView`). */
  kept: Live<Kept | 'unread' | undefined>;
  /** The applications, whose jobs it leaves out (`searchView`). */
  search: Live<Search | 'unread' | undefined>;
}) {
  const heading = useId();
  const read = useSyncExternalStore(kept.subscribe, kept.value);
  const searched = useSyncExternalStore(search.subscribe, search.value);
  const dashboard = useContext(DashboardAddress);
  // Nothing while either is read, so nothing shows only to go; applications that can't be read
  // leave nothing out.
  if (read === undefined || read === 'unread' || searched === undefined) return null;
  const shown = newJobsOf(read, searched === 'unread' ? [] : searched.cards);
  if (shown === undefined) return null;
  const jobsPage = `${dashboard}${hrefOf('jobs')}`;
  return (
    <section
      className={`${styles['search'] ?? ''} ${styles['next'] ?? ''}`}
      aria-labelledby={heading}
    >
      <h2 id={heading} className={styles['label']}>
        New jobs
      </h2>
      {shown.is === 'none-yet' ? (
        // A first run, before the feed has kept a job: the way to the boards it reads, as the
        // Jobs page's empty page offers them.
        <p className={styles['none']}>
          No jobs yet.{' '}
          <ButtonLink
            variant="link"
            inLine
            href={`${dashboard}${CHANGE_FEED}`}
            target="_blank"
            rel="noreferrer"
          >
            Pick the boards they come from
          </ButtonLink>
        </p>
      ) : (
        <>
          <ul className={styles['rows']}>
            {shown.jobs.map(({ id, title, company, place }) => (
              <li key={id}>
                {/* Its words are its name, a space between its lines. */}
                <a
                  className={`${styles['row'] ?? ''} ${styles['twoLines'] ?? ''}`}
                  data-own-focus
                  href={`${dashboard}${hrefOf('jobs', id)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <span className={styles['what']}>{title}</span>{' '}
                  <span className={styles['detail']}>
                    {[company, place].filter((part) => part !== '').join(DOT)}
                  </span>
                  <svg className={styles['chevron']} viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M9.5 6l6 6-6 6" />
                  </svg>
                </a>
              </li>
            ))}
          </ul>
          {shown.more > 0 && (
            <p className={styles['more']}>
              <ButtonLink variant="link" inLine href={jobsPage} target="_blank" rel="noreferrer">
                {`${String(shown.more)} more on the Jobs page`}
              </ButtonLink>
            </p>
          )}
        </>
      )}
    </section>
  );
}
