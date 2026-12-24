import { useContext, useEffect, useId, useMemo, useState, useSyncExternalStore } from 'react';
import { DashboardAddress } from '../../errors/Failure';
import { STRONG_FIT, WEAK_FIT } from '../../jobs/fit/fit';
import { logger } from '../../lib/logger';
import { DOT } from '../../lib/text';
import { ButtonLink } from '../../ui/components/Button';
import { FitScore } from '../../ui/components/Progress';
import type { FitScores } from '../feed/fit-scores';
import type { Live } from '../live';
import { hrefOf } from '../router';
import { MOST_SCORED, newJobsOf, notApplied, type Kept, type NewJob } from './new-jobs';
import type { Search } from './search-glance';
import styles from './your-search.module.css';

/*
 * New jobs under the search, with the panel away from a job (DESIGN 7, "New jobs in the panel,
 * away from a job"): the best fits of those kept since the person looked at the Jobs page, each
 * opening the job's page in the dashboard, then how many more there are there.
 */

const never = () => () => undefined;
const none = () => 0;

/**
 * The fits of the new jobs `left`, against the profile in use, worked out as they come: undefined
 * till they're in, so nothing is put in another order in front of the person; null with no
 * profile to measure, or where it can't be read. The profile is read as the first job comes, so
 * one made meanwhile, as setup is finished in a tab, is measured.
 */
function useScores(
  newScores: (() => Promise<FitScores | undefined>) | undefined,
  left: readonly NewJob[] | undefined,
): FitScores | null | undefined {
  const [scores, setScores] = useState<FitScores | null>();
  const any = left !== undefined && left.length > 0;
  useEffect(() => {
    if (!any) return undefined;
    let current = true;
    (newScores?.() ?? Promise.resolve(undefined)).then(
      (made) => {
        if (current) setScores(made ?? null);
      },
      (error: unknown) => {
        logger.warn('Side panel: the new jobs’ fits couldn’t be worked out', error);
        if (current) setScores(null);
      },
    );
    return () => {
      current = false;
    };
  }, [newScores, any]);
  useEffect(() => {
    if (left !== undefined) void scores?.ask(left.slice(0, MOST_SCORED));
  }, [scores, left]);
  useSyncExternalStore(scores?.subscribe ?? never, scores?.version ?? none);
  return scores;
}

export function NewJobs({
  kept,
  search,
  newScores,
}: {
  /** The jobs kept since the last look (`keptView`). */
  kept: Live<Kept | 'unread' | undefined>;
  /** The applications, whose jobs it leaves out (`searchView`). */
  search: Live<Search | 'unread' | undefined>;
  /** The fits to go by, against the profile in use; none with no profile to measure. */
  newScores?: () => Promise<FitScores | undefined>;
}) {
  const heading = useId();
  const read = useSyncExternalStore(kept.subscribe, kept.value);
  const searched = useSyncExternalStore(search.subscribe, search.value);
  const dashboard = useContext(DashboardAddress);
  // Nothing while either is read, so nothing shows only to go; applications that can't be read
  // leave nothing out.
  const left = useMemo(
    () =>
      read === undefined || read === 'unread' || searched === undefined
        ? undefined
        : notApplied(read.since, searched === 'unread' ? [] : searched.cards),
    [read, searched],
  );
  const scores = useScores(newScores, left);
  // The ones shown last stay while the fits of any come since are worked out.
  const [held, setHeld] = useState<readonly NewJob[]>();
  const scored = left?.slice(0, MOST_SCORED);
  const ready = scored !== undefined && scores !== undefined && scores?.tally(scored) !== undefined;
  if (held !== left && (ready || (left !== undefined && scores === null))) setHeld(left);
  if (held === undefined) return null;
  const scoreOf = (id: string) => scores?.of(id);
  const shown = newJobsOf(held, scoreOf);
  if (shown === undefined) return null;
  const byFit = shown.jobs.some(({ id }) => scoreOf(id) !== undefined);
  const jobsPage = `${dashboard}${hrefOf('jobs')}`;
  return (
    <section className={styles['search']} aria-labelledby={heading}>
      <h2 id={heading} className={styles['label']}>
        {byFit ? 'New jobs, best fit first' : 'New jobs'}
      </h2>
      <ul className={styles['rows']}>
        {shown.jobs.map(({ id, title, company, place }) => {
          const score = scoreOf(id);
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
      {shown.more > 0 && (
        <p className={styles['more']}>
          <ButtonLink variant="link" inLine href={jobsPage} target="_blank" rel="noreferrer">
            {`${String(shown.more)} more on the Jobs page`}
          </ButtonLink>
        </p>
      )}
    </section>
  );
}
