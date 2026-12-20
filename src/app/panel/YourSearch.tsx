import { useContext, useId, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Highlighter } from '../../ui/components/Brand';
import { TargetBar } from '../../ui/components/Progress';
import { DashboardAddress } from '../../errors/Failure';
import { DOT } from '../../lib/text';
import { firstDayOf } from '../applications/weekly-goal';
import type { Live } from '../live';
import { hrefOf } from '../router';
import { glanceOf, type Search } from './search-glance';
import styles from './your-search.module.css';

/*
 * The person's search under the panel's head card, on its quiet pages (DESIGN 7, "The panel's
 * quiet pages show the search"): what's in play and the week against the goal, then the next
 * interview and the soonest step due, each opening its application in the dashboard.
 */

export function YourSearch({
  view,
  now = Date.now,
}: {
  /** The applications and the goal, kept read (`searchView`). */
  view: Live<Search | 'unread' | undefined>;
  now?: () => number;
}) {
  const [firstDay] = useState(() => firstDayOf());
  const heading = useId();
  const search = useSyncExternalStore(view.subscribe, view.value);
  // Nothing while it's read, or where it can't be (logged as it's read): it holds no room, so
  // nothing shows only to change.
  if (search === undefined || search === 'unread') return null;
  const glance = glanceOf(search, now(), firstDay);
  if (glance === undefined) return null;
  const { line, week, interview, step } = glance;
  return (
    <section className={styles['search']} aria-labelledby={heading}>
      <h2 id={heading} className={styles['label']}>
        Your search
      </h2>
      <p className={styles['line']}>{line}</p>
      {week !== undefined && (
        <div className={styles['bar']}>
          <TargetBar done={week.sent} of={week.goal} />
        </div>
      )}
      {(interview !== undefined || step !== undefined) && (
        <ul className={styles['rows']}>
          {interview !== undefined && (
            <Row id={interview.id} kind="Interview" what={interview.what}>
              {interview.when}
            </Row>
          )}
          {step !== undefined && (
            <Row id={step.id} kind="Next step" what={step.words} marked={step.day.byToday}>
              {/* Due by today, on the highlighter, as the dashboard's steps say it. */}
              {step.day.byToday ? (
                <Highlighter size="label">{step.day.words}</Highlighter>
              ) : (
                step.day.words
              )}
              {DOT}
              {step.application}
            </Row>
          )}
        </ul>
      )}
    </section>
  );
}

/** A row that opens an application's page in the dashboard, in a tab of its own. */
function Row({
  id,
  kind,
  what,
  marked = false,
  children,
}: {
  id: string;
  kind: string;
  what: string;
  /** Whether its day is on the highlighter, which takes more room. */
  marked?: boolean;
  children: ReactNode;
}) {
  const dashboard = useContext(DashboardAddress);
  return (
    <li>
      <a
        className={styles['row']}
        data-own-focus
        href={`${dashboard}${hrefOf('applications', id)}`}
        target="_blank"
        rel="noreferrer"
      >
        <span className={styles['kind']}>{kind}</span>
        <span className={styles['what']}>{what}</span>
        <span className={`${styles['detail'] ?? ''} ${marked ? (styles['marked'] ?? '') : ''}`}>
          {children}
        </span>
        <svg className={styles['chevron']} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9.5 6l6 6-6 6" />
        </svg>
      </a>
    </li>
  );
}
