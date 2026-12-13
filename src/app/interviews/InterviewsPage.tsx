import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { KeptInterview, KeptInterviews } from '../../calendars/kept-interviews';
import { ERRORS, type ErrorEntry, withCode } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { Highlighter } from '../../ui/components/Brand';
import { Skeleton } from '../../ui/components/Skeleton';
import { EmptyState } from '../../ui/components/States';
import { showToast, Toasts } from '../../ui/components/Toast';
import { focusOnceReachable } from '../../ui/focus-once-reachable';
import parts from '../applications/application.module.css';
import { InterviewCard, shownOrder } from '../applications/Interviews';
import type { Live } from '../live';
import { hrefOf } from '../router';
import type { InterviewsRead, Listed } from './interviews-read';
import styles from './interviews.module.css';
import { NotOnYourBoard } from './NotOnYourBoard';

/*
 * The Interviews page (SPEC 4.12; DESIGN 7, "Interviews"): every interview found in their
 * calendars, "Coming up", soonest first, then "Past", the last 30 days', latest first, each card
 * naming its application; then "Not on your board", those whose titles say they're interviews but
 * that name no application. A heading with nothing under it isn't shown.
 */

const DAY = 24 * 60 * 60 * 1000;
/** How far back "Past" goes, as far as a calendar's read does. */
const PAST = 30 * DAY;

/** Settings, opened at its "Calendars". */
export const ADD_CALENDAR = `${hrefOf('settings')}?focus=calendars`;

/** Taking an event off "Not on your board", and putting it back with "Undo". */
export type Dismissals = Pick<KeptInterviews, 'dismiss' | 'undismiss'>;

/** A dismissal or its undoing, for focus to follow once the page shows it. */
interface Follow {
  uid: string;
  /** Whether what's shown has the change yet. */
  shows: (unplaced: readonly KeptInterview[]) => boolean;
  /** Where focus goes where it no longer shows: the card that took its place. */
  instead?: string | undefined;
}

/** The card that takes a card's place in its list, where it leaves it. */
const placeOf = (uid: string, from: readonly KeptInterview[]) => {
  const place = from.findIndex((each) => each.uid === uid);
  return (from[place + 1] ?? from[place - 1])?.uid;
};

const has = (unplaced: readonly KeptInterview[], uid: string) =>
  unplaced.some((each) => each.uid === uid);

export function InterviewsPage({
  interviews,
  readCalendars,
  dismissals,
  now = Date.now,
}: {
  /** Every interview with its application, and how many calendars there are (`interviewsRead`). */
  interviews: Live<InterviewsRead | 'unread' | undefined>;
  /**
   * Reads their calendars not read lately, as the page opens (`readAsItOpens`); what it finds
   * shows as it's kept.
   */
  readCalendars?: () => void;
  dismissals: Dismissals;
  now?: () => number;
}) {
  const read = useSyncExternalStore(interviews.subscribe, interviews.value);
  useEffect(() => {
    readCalendars?.();
  }, [readCalendars]);
  const page = useRef<HTMLDivElement>(null);
  const follow = useRef<Follow | undefined>(undefined);
  /** A dismissal that wasn't kept, said under "Not on your board". */
  const [failed, setFailed] = useState<ErrorEntry | undefined>(undefined);
  /** The last thing on the page was dismissed: the empty state in its place takes the focus. */
  const [emptied, setEmptied] = useState(false);

  // Focus follows a card dismissed to the one that takes its place, else the page's first
  // heading; and a card put back with "Undo" to its "Not an interview".
  useLayoutEffect(() => {
    const want = follow.current;
    if (typeof read !== 'object' || want?.shows(read.unplaced) !== true) return;
    follow.current = undefined;
    const dismissOf = (uid: string | undefined) =>
      uid === undefined
        ? undefined
        : page.current?.querySelector<HTMLElement>(`[data-interview="${CSS.escape(uid)}"] button`);
    focusOnceReachable(
      dismissOf(want.uid) ??
        dismissOf(want.instead) ??
        page.current?.querySelector<HTMLElement>('h2'),
    );
  });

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
  const unplaced = shownOrder(
    read.unplaced.filter(({ end }) => end > current - PAST),
    current,
  );

  /**
   * "Not an interview": it goes, with a toast whose "Undo" gives it back. Where it can't be given
   * back, the toast says so, and its "Undo" tries again.
   */
  const dismiss = async (interview: KeptInterview) => {
    const { uid } = interview;
    const alone = coming.length + past.length + unplaced.length === 1;
    follow.current = {
      uid,
      shows: (shown) => !has(shown, uid),
      instead: placeOf(uid, unplaced),
    };
    let dismissed: boolean;
    try {
      dismissed = await dismissals.dismiss(uid);
    } catch (error) {
      logger.error('Interviews: an event couldn’t be dismissed', error);
      follow.current = undefined;
      setFailed(ERRORS.interviewUndismissed);
      return;
    }
    setFailed(undefined);
    setEmptied(alone);
    // Gone already, as a read took it off: there's nothing to give back.
    if (!dismissed) return;
    const undo = async () => {
      follow.current = { uid, shows: (shown) => has(shown, uid) };
      setEmptied(false);
      try {
        await dismissals.undismiss(uid);
      } catch (error) {
        logger.error('Interviews: a dismissed event couldn’t be put back', error);
        follow.current = undefined;
        showToast({ text: withCode(ERRORS.interviewUnreturned), undo });
      }
    };
    showToast({ text: 'Dismissed.', undo });
  };

  return (
    <>
      {coming.length === 0 && past.length === 0 && unplaced.length === 0 ? (
        read.calendars === 0 ? (
          <EmptyState
            title={<>no interviews {yet}</>}
            action={{ label: 'add a calendar', href: ADD_CALENDAR }}
            focus={emptied}
          >
            add your calendar’s private link, and interviews show up here.
          </EmptyState>
        ) : (
          <EmptyState title={<>no interviews {yet}</>} focus={emptied}>
            fillfree reads your calendar every hour. interviews with companies on your board show up
            here.
          </EmptyState>
        )
      ) : (
        <div ref={page} className={styles['page']}>
          {coming.length > 0 && <Part title="Coming up" listed={coming} now={current} />}
          {past.length > 0 && <Part title="Past" listed={past} now={current} />}
          {unplaced.length > 0 && (
            <NotOnYourBoard
              interviews={unplaced}
              now={current}
              failed={failed}
              onDismiss={(interview) => void dismiss(interview)}
            />
          )}
        </div>
      )}
      <Toasts />
    </>
  );
}

const yet = <Highlighter size="title">yet.</Highlighter>;

function Part({ title, listed, now }: { title: string; listed: readonly Listed[]; now: number }) {
  const named = useId();
  return (
    <section className={parts['part']} aria-labelledby={named}>
      <h2 id={named} tabIndex={-1} className={parts['partTitle']}>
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
