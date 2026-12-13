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
import { applicationWords } from '../applications/due-steps';
import { InterviewCard, shownOrder } from '../applications/Interviews';
import type { Live } from '../live';
import { hrefOf } from '../router';
import type { InterviewsRead, Listed, Named } from './interviews-read';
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

/**
 * What's changed under "Not on your board": an event put on an application or dismissed, and
 * either put back with "Undo".
 */
export type InterviewChanges = Pick<
  KeptInterviews,
  'choose' | 'unchoose' | 'dismiss' | 'undismiss'
>;

/** A change to a card, for focus to follow once the page shows it. */
interface Follow {
  /** Whether what's shown has the change yet. */
  shows: (read: InterviewsRead) => boolean;
  /** What takes the focus then. */
  to: () => HTMLElement | null | undefined;
}

/** A card's "Which application?", its "Not an interview", and its application's link. */
const CHOOSE = 'button[aria-haspopup="listbox"]';
const DISMISS = 'button[aria-label^="Not an interview"]';
const OPEN = `a[href^="${hrefOf('applications')}/"]`;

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
  changes,
  now = Date.now,
}: {
  /** Every interview with its application, and how many calendars there are (`interviewsRead`). */
  interviews: Live<InterviewsRead | 'unread' | undefined>;
  /**
   * Reads their calendars not read lately, as the page opens (`readAsItOpens`); what it finds
   * shows as it's kept.
   */
  readCalendars?: () => void;
  changes: InterviewChanges;
  now?: () => number;
}) {
  const read = useSyncExternalStore(interviews.subscribe, interviews.value);
  useEffect(() => {
    readCalendars?.();
  }, [readCalendars]);
  const page = useRef<HTMLDivElement>(null);
  const follow = useRef<Follow | undefined>(undefined);
  /** A choice or a dismissal that wasn't kept, said under "Not on your board". */
  const [failed, setFailed] = useState<ErrorEntry | undefined>(undefined);
  /** The last thing on the page was dismissed: the empty state in its place takes the focus. */
  const [emptied, setEmptied] = useState(false);

  useLayoutEffect(() => {
    const want = follow.current;
    if (typeof read !== 'object' || want?.shows(read) !== true) return;
    follow.current = undefined;
    focusOnceReachable(want.to());
  });
  /** What `selector` finds on a card. */
  const on = (uid: string | undefined, selector: string) =>
    uid === undefined
      ? undefined
      : page.current?.querySelector<HTMLElement>(
          `[data-interview="${CSS.escape(uid)}"] ${selector}`,
        );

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
   * Focus as a card leaves "Not on your board": to `where` on it, where it shows elsewhere (its
   * application's link, put on one); else to the same control on the card that took its place;
   * else to the page's first heading.
   */
  const leaving = (uid: string, control: string, where?: string): Follow => {
    const instead = placeOf(uid, unplaced);
    return {
      shows: (shown) => !has(shown.unplaced, uid),
      to: () =>
        (where === undefined ? undefined : on(uid, where)) ??
        on(instead, control) ??
        page.current?.querySelector<HTMLElement>('h2'),
    };
  };
  /** Focus as "Undo" puts a card back: to the control that took it off. */
  const back = (uid: string, control: string): Follow => ({
    shows: (shown) => has(shown.unplaced, uid),
    to: () => on(uid, control),
  });

  /**
   * "Which application?": it goes to its place on the page, with a toast whose "Undo" takes it
   * off. Where it can't be taken off, the toast says so, and its "Undo" tries again.
   */
  const choose = async (interview: KeptInterview, application: Named) => {
    const { uid } = interview;
    follow.current = leaving(uid, CHOOSE, OPEN);
    let chosen: boolean;
    try {
      chosen = await changes.choose(uid, application.id);
    } catch (error) {
      logger.error('Interviews: an event couldn’t be put on an application', error);
      follow.current = undefined;
      setFailed(ERRORS.interviewUnplaced);
      return;
    }
    setFailed(undefined);
    // Gone already, as a read took it off: there's nothing to take back.
    if (!chosen) return;
    const undo = async () => {
      follow.current = back(uid, CHOOSE);
      try {
        await changes.unchoose(uid);
      } catch (error) {
        logger.error('Interviews: an event put on an application couldn’t be taken off', error);
        follow.current = undefined;
        showToast({ text: withCode(ERRORS.interviewStillPlaced), undo });
      }
    };
    showToast({ text: `Added to ${applicationWords(application)}.`, undo });
  };

  /**
   * "Not an interview": it goes, with a toast whose "Undo" gives it back. Where it can't be given
   * back, the toast says so, and its "Undo" tries again.
   */
  const dismiss = async (interview: KeptInterview) => {
    const { uid } = interview;
    const alone = coming.length + past.length + unplaced.length === 1;
    follow.current = leaving(uid, DISMISS);
    let dismissed: boolean;
    try {
      dismissed = await changes.dismiss(uid);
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
      follow.current = back(uid, DISMISS);
      setEmptied(false);
      try {
        await changes.undismiss(uid);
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
              applications={read.applications}
              now={current}
              failed={failed}
              onChoose={(interview, application) => void choose(interview, application)}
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
