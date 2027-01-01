import { useContext, useId, useSyncExternalStore } from 'react';
import { ERRORS } from '../../errors/errors';
import { DashboardAddress } from '../../errors/Failure';
import { Trouble } from '../../errors/Trouble';
import { STRONG_FIT, WEAK_FIT } from '../../jobs/fit/fit';
import { DOT } from '../../lib/text';
import { ButtonLink } from '../../ui/components/Button';
import { FitScore } from '../../ui/components/Progress';
import type { Live } from '../live';
import { hrefOf } from '../router';
import { newJobsOf, type Kept } from './new-jobs';
import type { Search } from './search-glance';
import styles from './your-search.module.css';

/*
 * New jobs under the search, with the panel away from a job (DESIGN 7, "New jobs in the panel,
 * away from a job"): the best fits of those kept since the person looked at the Jobs page, each
 * opening the job's page in the dashboard, then the way to the rest.
 */

export function NewJobs({
  kept,
  search,
}: {
  /** The jobs kept since the last look, with their fits (`keptView`). */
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
  if (read === undefined || searched === undefined) return null;
  // Where neither can be, the search over it has said so.
  if (read === 'unread') {
    return searched === 'unread' ? null : <Trouble error={ERRORS.jobsUnread} step="jobs" />;
  }
  const shown = newJobsOf(read, searched === 'unread' ? [] : searched.cards);
  if (shown === undefined) return null;
  const byFit = shown.jobs.some(({ id }) => read.fits?.has(id));
  const jobsPage = `${dashboard}${hrefOf('jobs')}`;
  return (
    <section className={styles['search']} aria-labelledby={heading}>
      <h2 id={heading} className={styles['label']}>
        {byFit ? 'New jobs, best fit first' : 'New jobs'}
      </h2>
      <ul className={styles['rows']}>
        {shown.jobs.map(({ id, title, company, place }) => {
          const score = read.fits?.get(id);
          return (
            <li key={id}>
              {/* Its words are its name, a space between its lines. */}
              <a
                className={[styles['row'], styles['twoLines'], byFit ? styles['fitted'] : '']
                  .join(' ')
                  .trim()}
                data-own-focus
                href={`${dashboard}${hrefOf('jobs', id)}`}
                target="_blank"
                rel="noreferrer"
              >
                <span className={styles['what']}>{title}</span>{' '}
                <span className={styles['detail']}>
                  {[company, place].filter((part) => part !== '').join(DOT)}
                </span>
                {score !== undefined && (
                  <>
                    {' '}
                    <div className={styles['fit']}>
                      <FitScore
                        score={score}
                        strong={score >= STRONG_FIT}
                        weak={score < WEAK_FIT}
                        size="row"
                      />
                    </div>
                  </>
                )}
                <svg className={styles['chevron']} viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9.5 6l6 6-6 6" />
                </svg>
              </a>
            </li>
          );
        })}
      </ul>
      {shown.hasMore && (
        <p className={styles['more']}>
          <ButtonLink variant="link" inLine href={jobsPage} target="_blank" rel="noreferrer">
            More on the Jobs page
          </ButtonLink>
        </p>
      )}
    </section>
  );
}
