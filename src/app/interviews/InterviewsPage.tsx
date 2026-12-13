import { useEffect, useId, useSyncExternalStore } from 'react';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { Highlighter } from '../../ui/components/Brand';
import { Skeleton } from '../../ui/components/Skeleton';
import { EmptyState } from '../../ui/components/States';
import parts from '../applications/application.module.css';
import { InterviewCard } from '../applications/Interviews';
import type { Live } from '../live';
import { hrefOf } from '../router';
import type { InterviewsRead, Listed } from './interviews-read';
import styles from './interviews.module.css';

/*
 * The Interviews page (SPEC 4.12; DESIGN 7, "Interviews"): every interview found in their
 * calendars, "Coming up", soonest first, then "Past", the last 30 days', latest first, each card
 * naming its application. A heading with nothing under it isn't shown.
 */

const DAY = 24 * 60 * 60 * 1000;
/** How far back "Past" goes, as far as a calendar's read does. */
const PAST = 30 * DAY;

/** Settings, opened at its "Calendars". */
export const ADD_CALENDAR = `${hrefOf('settings')}?focus=calendars`;

export function InterviewsPage({
  interviews,
  readCalendars,
  now = Date.now,
}: {
  /** Every interview with its application, and how many calendars there are (`interviewsRead`). */
  interviews: Live<InterviewsRead | 'unread' | undefined>;
  /**
   * Reads their calendars not read lately, as the page opens (`readAsItOpens`); what it finds
   * shows as it's kept.
   */
  readCalendars?: () => void;
  now?: () => number;
}) {
  const read = useSyncExternalStore(interviews.subscribe, interviews.value);
  useEffect(() => {
    readCalendars?.();
  }, [readCalendars]);
  const current = now();
  if (read === undefined)
    return (
      <div className={styles['loading']} aria-busy="true" aria-label="Loading your interviews">
        <Skeleton type="body" width="long" />
        <Skeleton type="small" width="medium" />
      </div>
    );
  if (read === 'unread') return <Failure error={ERRORS.interviewsUnread} step="interviews" />;
  const coming = read.listed
    .filter(({ interview }) => interview.end > current)
    .sort((one, other) => one.interview.start - other.interview.start);
  const past = read.listed
    .filter(({ interview: { end } }) => end <= current && end > current - PAST)
    .sort((one, other) => other.interview.start - one.interview.start);
  if (coming.length === 0 && past.length === 0)
    return read.calendars === 0 ? (
      <EmptyState
        title={<>no interviews {yet}</>}
        action={{ label: 'add a calendar', href: ADD_CALENDAR }}
      >
        add your calendar’s private link, and interviews show up here.
      </EmptyState>
    ) : (
      <EmptyState title={<>no interviews {yet}</>}>
        fillfree reads your calendar every hour. interviews with companies on your board show up
        here.
      </EmptyState>
    );
  return (
    <div className={styles['page']}>
      {coming.length > 0 && <Part title="Coming up" listed={coming} now={current} />}
      {past.length > 0 && <Part title="Past" listed={past} now={current} />}
    </div>
  );
}

const yet = <Highlighter size="title">yet.</Highlighter>;

function Part({ title, listed, now }: { title: string; listed: readonly Listed[]; now: number }) {
  const named = useId();
  return (
    <section className={parts['part']} aria-labelledby={named}>
      <h2 id={named} className={parts['partTitle']}>
        {title}
      </h2>
      <ul className={parts['interviews']}>
        {listed.map(({ interview, application, contacts }) => (
          <InterviewCard
            key={interview.uid}
            interview={interview}
            contacts={contacts}
            now={now}
            application={application}
          />
        ))}
      </ul>
    </section>
  );
}
