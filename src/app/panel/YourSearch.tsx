import {
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { Highlighter } from '../../ui/components/Brand';
import { TargetBar } from '../../ui/components/Progress';
import { Tally } from '../../ui/components/Tally';
import { ERRORS } from '../../errors/errors';
import { DashboardAddress } from '../../errors/Failure';
import { Trouble } from '../../errors/Trouble';
import { DOT } from '../../lib/text';
import { OfferLine } from '../applications/OfferLine';
import { firstDayOf } from '../applications/weekly-goal';
import type { Live } from '../live';
import { hrefOf } from '../router';
import { WeekWords } from '../WeekWords';
import { glanceOf, type Glance, type Search } from './search-glance';
import leads from './search-leads.module.css';
import styles from './your-search.module.css';

const untold = () => () => undefined;

/*
 * The person's search under the panel's head card, on its quiet pages (DESIGN 7, "The panel's
 * quiet pages show the search"): what's in play and the week against the goal, then the next
 * interview and the soonest step due, each opening its application in the dashboard.
 */

/** The search at a glance, read as it changes: none while it's read, unread, or with none. */
export function useGlance(
  view: Live<Search | 'unread' | undefined> | undefined,
  now: () => number = Date.now,
): Glance | undefined {
  const [firstDay] = useState(() => firstDayOf());
  const search = useSyncExternalStore(view?.subscribe ?? untold, () => view?.value());
  return search === undefined || search === 'unread'
    ? undefined
    : glanceOf(search, now(), firstDay);
}

export function YourSearch({
  view,
  now,
}: {
  /** The applications and the goal, kept read (`searchView`). */
  view: Live<Search | 'unread' | undefined>;
  now?: () => number;
}) {
  const heading = useId();
  const read = useSyncExternalStore(view.subscribe, view.value);
  const glance = useGlance(view, now);
  if (read === 'unread') return <Trouble error={ERRORS.applicationsUnread} step="applications" />;
  // Nothing while it's read: it holds no room, so nothing shows only to change.
  if (glance === undefined) return null;
  return (
    <section className={styles['search']} aria-labelledby={heading}>
      <h2 id={heading} className={styles['label']}>
        Your search
      </h2>
      <p className={styles['line']}>{glance.line}</p>
      {glance.week !== undefined && (
        <div className={styles['bar']}>
          <TargetBar done={glance.week.sent} of={glance.week.goal} />
        </div>
      )}
      <NextUp glance={glance} />
    </section>
  );
}

/**
 * The search in the opening card's place, away from a job, once they've used the panel (DESIGN 7,
 * "The panel away from a job has something to do"): on the brand ground in the Applications
 * head's words, with the way to a job, then what's next under it.
 */
export function SearchLeads({
  glance,
  way,
  focus,
}: {
  glance: Glance;
  /** The way to a job, the card's button. */
  way: ReactNode;
  /** Its heading takes the focus, as the opening card's does. */
  focus: boolean;
}) {
  const heading = useId();
  const label = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus) label.current?.focus();
  }, [focus]);
  const { counted, offers, sent, week } = glance;
  return (
    <section aria-labelledby={heading}>
      <div className={leads['card']} data-surface="brand">
        <h2
          id={heading}
          ref={label}
          className={leads['label']}
          {...(focus ? { tabIndex: -1 } : {})}
        >
          Your search
        </h2>
        <p className={leads['line']}>
          {offers === undefined ? (
            <>
              <Highlighter size="title">
                <Tally count={counted.count} />
              </Highlighter>{' '}
              {counted.words}.
            </>
          ) : (
            <OfferLine offers={offers} size="title" />
          )}
        </p>
        <div className={leads['week']}>
          {week !== undefined && (
            <div className={leads['bar']}>
              <TargetBar done={week.sent} of={week.goal} />
            </div>
          )}
          <p className={leads['words']}>
            <WeekWords sent={sent} goal={week?.goal ?? null} />
          </p>
        </div>
        {way}
      </div>
      <NextUp glance={glance} />
    </section>
  );
}

/** The next interview and the soonest step due, a row each: nothing with neither. */
function NextUp({ glance: { interview, step } }: { glance: Glance }) {
  if (interview === undefined && step === undefined) return null;
  return (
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
