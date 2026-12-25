import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { GivenInterview, InterviewsByHand } from '../../calendars/interviews-by-hand';
import type { KeptInterview, KeptInterviews } from '../../calendars/kept-interviews';
import { ERRORS, type ErrorEntry, withCode } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { Skeleton } from '../../ui/components/Skeleton';
import { showToast, Toasts } from '../../ui/components/Toast';
import { focusOnceReachable } from '../../ui/focus-once-reachable';
import type { ApplicationRecord } from '../../tracker/record';
import { AddApplication, type Adding } from '../applications/AddApplication';
import { applicationWords } from '../applications/due-steps';
import { readyOf } from '../applications/get-ready';
import { shownOrder } from '../applications/Interviews';
import type { Live } from '../live';
import { PageBody } from '../PageHead';
import { hrefOf } from '../router';
import { type AddedInterview, AddInterview } from './AddInterview';
import { EditInterview } from './EditInterview';
import { EmptyInterviews } from './EmptyInterviews';
import { startFrom } from './from-title';
import { PAST_DAYS } from './head-words';
import type { InterviewsRead, Listed, Named } from './interviews-read';
import { InterviewsHead } from './InterviewsHead';
import { InterviewWeeks } from './InterviewWeeks';
import styles from './interviews.module.css';
import { NotOnYourBoard } from './NotOnYourBoard';
import { OnTheBoard } from './OnTheBoard';
import type { Marked } from './weeks';

/*
 * The Interviews page (SPEC 4.12; DESIGN 7, "Interviews"): its head, how many are coming up and
 * the next one, then every interview found in their calendars, "Coming up", soonest first, the
 * next one's "Get ready" open until its steps are done or they close it, then
 * "Past", the last 30 days', latest first, each card naming its application, which "Change
 * application" changes; then "Not on your board", those whose titles say they're interviews but
 * that name no application. A heading with nothing under it isn't shown; with nothing at all, the
 * head is the page's empty state. From 1280px the weeks they fall in are beside the list.
 */

const DAY = 24 * 60 * 60 * 1000;
/** How far back "Past" goes, as far as a calendar's read does. */
const PAST = PAST_DAYS * DAY;

/**
 * What's changed on the page: an event put on an application, moved to another or dismissed, and
 * each put back with "Undo"; and a card's "Get ready", a step ticked, and their own added,
 * edited, deleted and put back.
 */
export type InterviewChanges = Pick<
  KeptInterviews,
  | 'choose'
  | 'unchoose'
  | 'dismiss'
  | 'undismiss'
  | 'tick'
  | 'addStep'
  | 'editStep'
  | 'deleteStep'
  | 'restoreStep'
  | 'rate'
  | 'remember'
>;

/** What's changed of an interview of their own: added, edited, deleted and put back. */
export type ByHandChanges = Pick<InterviewsByHand, 'add' | 'edit' | 'delete' | 'putBack'>;

/** A change to a card, for focus to follow once the page shows it. */
interface Follow {
  /** Whether what's shown has the change yet. */
  shows: (read: InterviewsRead) => boolean;
  /** What takes the focus then. */
  to: () => HTMLElement | null | undefined;
}

/**
 * A card's "Add it to your applications", its "Choose an application", its "Not an interview", its
 * application's link, and its "Change application".
 */
const ADD = 'button[aria-label^="Add it to your applications"]';
const CHOOSE = 'button[aria-label^="Choose an application"]';
const DISMISS = 'button[aria-label^="Not an interview"]';
const OPEN = `a[href^="${hrefOf('applications')}/"]`;
const CHANGE = 'button[aria-label^="Change application"]';
/** On one they added, its "Edit" and its "Delete". */
const EDIT = 'button[aria-label^="Edit the interview"]';
const DELETE = 'button[aria-label^="Delete the interview"]';
/** A step of a card's "Get ready", and one that's left. */
const STEP = 'input[type="checkbox"]';
const LEFT = `${STEP}:not(:checked)`;

/** The card that takes a card's place in its list, where it leaves it. */
const placeOf = (uid: string, from: readonly KeptInterview[]) => {
  const place = from.findIndex((each) => each.uid === uid);
  return (from[place + 1] ?? from[place - 1])?.uid;
};

const has = (unplaced: readonly KeptInterview[], uid: string) =>
  unplaced.some((each) => each.uid === uid);

/** Whether an interview's on the given application; with none given, whether it's listed. */
const listedOn = (listed: readonly Listed[], uid: string, recordId?: string) =>
  listed.some(
    ({ interview, application }) =>
      interview.uid === uid && (recordId === undefined || application.id === recordId),
  );

export function InterviewsPage({
  interviews,
  readCalendars,
  changes,
  adding,
  byHand,
  now = Date.now,
}: {
  /**
   * Reads every interview with its application, and how many calendars there are
   * (`interviewsRead`), afresh for each visit.
   */
  interviews: () => Live<InterviewsRead | 'unread' | undefined>;
  /**
   * Reads their calendars not read lately, as the page opens (`readAsItOpens`); what it finds
   * shows as it's kept.
   */
  readCalendars?: () => void;
  changes: InterviewChanges;
  /** Adds the application one's for, where it isn't on the board. */
  adding: Adding;
  /** Changes interviews they have in no calendar here. */
  byHand: ByHandChanges;
  now?: () => number;
}) {
  // Read afresh each visit, as an application's page is: a card shown from the last visit's read
  // would start from what was kept then, and a box on it would keep its words from then.
  const reading = useMemo(() => interviews(), [interviews]);
  const read = useSyncExternalStore(reading.subscribe, reading.value);
  useEffect(() => {
    readCalendars?.();
  }, [readCalendars]);
  const page = useRef<HTMLDivElement>(null);
  /** The head and the body, for the head's heading. */
  const whole = useRef<HTMLDivElement>(null);
  const follow = useRef<Follow | undefined>(undefined);
  /** A choice, a move or a dismissal that wasn't kept, said under the card's part. */
  const [failed, setFailed] = useState<{ uid: string; error: ErrorEntry } | undefined>(undefined);
  /**
   * The cards whose "Get ready" has been opened or closed this visit, by hand or as the next one's
   * opens by itself, and which it is now.
   */
  const [readyOpen, setReadyOpen] = useState<ReadonlyMap<string, boolean>>(() => new Map());
  /** The last one that was next, whose steps show by themselves, until they start on it. */
  const [byItself, setByItself] = useState<string | undefined>(undefined);
  /**
   * The interview whose "Which application?" is open, from its "Change application" or its "Choose
   * an application".
   */
  const [changing, setChanging] = useState<string | undefined>(undefined);
  /** The interview "Add an application" is open for, or was last, as it says so till it's gone. */
  const [addFor, setAddFor] = useState<KeptInterview | undefined>(undefined);
  const [addOpen, setAddOpen] = useState(false);
  /** Whether "Add an interview" is open. */
  const [byHandOpen, setByHandOpen] = useState(false);
  /** The interview "Edit the interview" is open for, or was last, as it says so till it's gone. */
  const [editing, setEditing] = useState<Listed | undefined>(undefined);
  const [editOpen, setEditOpen] = useState(false);

  // Gone while it was open, as a read took it off: it isn't to open again by itself.
  if (
    changing !== undefined &&
    typeof read === 'object' &&
    !listedOn(read.listed, changing) &&
    !(has(read.unplaced, changing) && read.applications.length > 0)
  )
    setChanging(undefined);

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

  /** The page's first heading, or the head's where there's nothing under it. */
  const heading = () =>
    page.current?.querySelector<HTMLElement>('h2') ??
    whole.current?.querySelector<HTMLElement>('h1');

  /** A card's "Get ready" opened or closed by them, or started on: it's theirs from then. */
  const readyChange = (uid: string, open: boolean) => {
    setByItself((was) => (was === uid ? undefined : was));
    setReadyOpen((was) => new Map(was).set(uid, open));
  };

  const current = now();
  if (read === undefined)
    return (
      <>
        <InterviewsHead
          shown="loading"
          now={current}
          onReady={() => undefined}
          onAdd={() => undefined}
        />
        <PageBody>
          <div className={styles['loading']} aria-busy="true" aria-label="Loading your interviews">
            <Skeleton type="body" width="long" />
            <Skeleton type="small" width="medium" />
          </div>
        </PageBody>
      </>
    );
  if (read === 'unread')
    return (
      <>
        <InterviewsHead
          shown="unread"
          now={current}
          onReady={() => undefined}
          onAdd={() => undefined}
        />
        <PageBody>
          <Failure error={ERRORS.interviewsUnread} step="interviews" />
        </PageBody>
      </>
    );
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
   * else to the page's first heading, or the head's where it was the last.
   */
  const leaving = (uid: string, control: string, where?: string): Follow => {
    const instead = placeOf(uid, unplaced);
    return {
      shows: (shown) => !has(shown.unplaced, uid),
      to: () =>
        (where === undefined ? undefined : on(uid, where)) ?? on(instead, control) ?? heading(),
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
      setFailed({ uid, error: ERRORS.interviewUnplaced });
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
   * "Add it to your applications", added: the interview goes on it, as one chosen does, with a
   * toast whose "Undo" takes both back. Added and not put on it, that's said under the part, where
   * it can be chosen now.
   */
  const added = async (interview: KeptInterview, record: ApplicationRecord) => {
    setAddOpen(false);
    const { uid } = interview;
    follow.current = leaving(uid, ADD, OPEN);
    let error: ErrorEntry | undefined;
    try {
      await changes.choose(uid, record.id);
    } catch (cause) {
      logger.error('Interviews: an event couldn’t be put on the application added for it', cause);
      follow.current = undefined;
      error = ERRORS.interviewUnplaced;
    }
    setFailed(error === undefined ? undefined : { uid, error });
    const undo = async () => {
      follow.current = back(uid, ADD);
      try {
        await changes.unchoose(uid);
        await adding.undo(record.id);
      } catch (cause) {
        logger.error('Interviews: an application added for an event couldn’t be taken off', cause);
        follow.current = undefined;
        showToast({ text: withCode(ERRORS.addUndone), undo });
      }
    };
    showToast({ text: `Added ${applicationWords(record)} to your applications.`, undo });
  };

  /**
   * "Add an interview", added: focus goes to its application's link on its card, with a toast whose
   * "Undo" takes it off, and the application with it where that was added for it, focus back on
   * "Add an interview", the head's last button.
   */
  const addedByHand = ({ uid, application }: AddedInterview) => {
    setByHandOpen(false);
    follow.current = { shows: (shown) => listedOn(shown.listed, uid), to: () => on(uid, OPEN) };
    const undo = async () => {
      follow.current = {
        shows: (shown) => !listedOn(shown.listed, uid),
        to: () => [...(whole.current?.querySelectorAll<HTMLElement>('header button') ?? [])].at(-1),
      };
      try {
        await byHand.delete(uid);
        if (application !== undefined) await adding.undo(application.id);
      } catch (error) {
        logger.error('Interviews: an interview added by hand couldn’t be taken off', error);
        follow.current = undefined;
        showToast({ text: withCode(ERRORS.interviewStillAdded), undo });
      }
    };
    showToast({
      text:
        application === undefined
          ? 'Interview added.'
          : `Added the interview and ${applicationWords(application)}.`,
      undo,
    });
  };

  /**
   * "Not an interview": it goes, with a toast whose "Undo" gives it back. Where it can't be given
   * back, the toast says so, and its "Undo" tries again.
   */
  const dismiss = async (interview: KeptInterview) => {
    const { uid } = interview;
    follow.current = leaving(uid, DISMISS);
    let dismissed: boolean;
    try {
      dismissed = await changes.dismiss(uid);
    } catch (error) {
      logger.error('Interviews: an event couldn’t be dismissed', error);
      follow.current = undefined;
      setFailed({ uid, error: ERRORS.interviewUndismissed });
      return;
    }
    setFailed(undefined);
    // Gone already, as a read took it off: there's nothing to give back.
    if (!dismissed) return;
    const undo = async () => {
      follow.current = back(uid, DISMISS);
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

  /** "Change application", "Choose an application": its "Which application?" opens, its list open. */
  const open = ({ uid }: KeptInterview) => {
    setChanging(uid);
  };

  /**
   * Its list closed: the field goes. The list gives the focus back to what opened it, and a move or
   * a choice takes it on to the application's link.
   */
  const close = () => {
    setChanging(undefined);
  };

  /**
   * Another chosen in "Which application?": the card names it, with focus on its link, and a
   * toast whose "Undo" puts it back where it was. Where it can't be put back, the toast says so,
   * and its "Undo" tries again.
   */
  const move = async (listed: Listed, application: Named) => {
    const { interview } = listed;
    const { uid } = interview;
    // Where it's gone instead, as a read took it off meanwhile, the page's first heading.
    follow.current = {
      shows: (shown) => listedOn(shown.listed, uid, application.id) || !listedOn(shown.listed, uid),
      to: () => on(uid, OPEN) ?? page.current?.querySelector<HTMLElement>('h2'),
    };
    let moved: boolean;
    try {
      moved = await changes.choose(uid, application.id);
    } catch (error) {
      logger.error('Interviews: an interview couldn’t be moved to another application', error);
      follow.current = undefined;
      setFailed({ uid, error: ERRORS.interviewUnmoved });
      return;
    }
    setFailed(undefined);
    // Gone already, as a read took it off: there's nothing to put back.
    if (!moved) return;
    const undo = async () => {
      follow.current = {
        shows: (shown) => listedOn(shown.listed, uid, listed.application.id),
        to: () => on(uid, CHANGE),
      };
      try {
        await changes.unchoose(uid, interview);
      } catch (error) {
        logger.error('Interviews: a moved interview couldn’t be moved back', error);
        follow.current = undefined;
        showToast({ text: withCode(ERRORS.interviewNotMovedBack), undo });
      }
    };
    showToast({ text: `Moved to ${applicationWords(application)}.`, undo });
  };

  /**
   * "Edit the interview", saved: focus goes back to its "Edit", once its card is in the part its new
   * end has it in; where it was gone instead, as deleted in another tab, to the page's first heading.
   */
  const edited = (uid: string, { end }: GivenInterview) => {
    setEditOpen(false);
    follow.current = {
      shows: ({ listed }) => {
        const shown = listed.find(({ interview }) => interview.uid === uid)?.interview;
        return shown === undefined || shown.end === end;
      },
      to: () => on(uid, EDIT) ?? heading(),
    };
  };

  /**
   * "Delete", on one they added: it goes, with a toast whose "Undo" puts it back with its steps and
   * what they wrote. Where it can't be put back, the toast says so, and its "Undo" tries again.
   */
  const remove = async (interview: KeptInterview) => {
    const { uid } = interview;
    const beside = (interview.end > current ? coming : past).map((each) => each.interview);
    const instead = placeOf(uid, beside);
    follow.current = {
      shows: (shown) => !listedOn(shown.listed, uid),
      to: () => on(instead, DELETE) ?? on(instead, OPEN) ?? heading(),
    };
    let deleted: KeptInterview | undefined;
    try {
      deleted = await byHand.delete(uid);
    } catch (error) {
      logger.error('Interviews: an interview added by hand couldn’t be deleted', error);
      follow.current = undefined;
      setFailed({ uid, error: ERRORS.interviewUndeleted });
      return;
    }
    setFailed(undefined);
    // Gone already, as from another tab: there's nothing to put back.
    if (deleted === undefined) return;
    const taken = deleted;
    const undo = async () => {
      follow.current = {
        shows: (shown) => listedOn(shown.listed, uid),
        to: () => on(uid, DELETE),
      };
      try {
        await byHand.putBack(taken);
      } catch (error) {
        logger.error('Interviews: a deleted interview couldn’t be put back', error);
        follow.current = undefined;
        showToast({ text: withCode(ERRORS.interviewStillDeleted), undo });
      }
    };
    showToast({ text: 'Interview deleted.', undo });
  };

  /** What's to be said under a part, where the card that failed is in it. */
  const failedIn = (uids: readonly string[]) =>
    failed !== undefined && uids.includes(failed.uid) ? failed.error : undefined;
  const onBoard = (title: string, listed: readonly Listed[]) => (
    <OnTheBoard
      title={title}
      listed={listed}
      applications={read.applications}
      now={current}
      changing={changing}
      failed={failedIn(listed.map(({ interview }) => interview.uid))}
      onOpen={({ interview }) => {
        open(interview);
      }}
      onMove={(each, application) => void move(each, application)}
      onClose={close}
      onEdit={(each) => {
        setEditing(each);
        setEditOpen(true);
      }}
      onDelete={({ interview }) => void remove(interview)}
      changes={changes}
      readyOpen={readyOpen}
      onReadyOpen={readyChange}
    />
  );

  const next = coming[0];
  // The next one's steps show by themselves, once: finished, or put away, they stay as they are.
  // One that opened so and they haven't started on makes way as a sooner one is found, or added, and
  // opens again if it's next again.
  if (next !== undefined && !readyOpen.has(next.interview.uid)) {
    const { uid } = next.interview;
    const { done, of } = readyOf(next.interview);
    setReadyOpen((was) => {
      const changed = new Map(was);
      if (byItself !== undefined) changed.delete(byItself);
      return changed.set(uid, done < of);
    });
    setByItself(uid);
  }
  /**
   * "Get ready for it", "Look it over": the next one's checklist is open, focus on the first step
   * left, or on its first where none is.
   */
  const ready = () => {
    if (next === undefined) return;
    const { uid } = next.interview;
    follow.current = { shows: () => true, to: () => on(uid, LEFT) ?? on(uid, STEP) };
    readyChange(uid, true);
  };
  const empty = coming.length === 0 && past.length === 0 && unplaced.length === 0;
  // Each one on the weeks beside the list: over, to come, or on no application yet.
  const marked: readonly Marked[] = [
    ...past.map(({ interview }): Marked => ({ at: interview.start, mark: 'done' })),
    ...coming.map(({ interview }): Marked => ({ at: interview.start, mark: 'coming' })),
    ...unplaced.map(({ start }): Marked => ({ at: start, mark: 'needs' })),
  ];
  const unplacedComing = unplaced.filter(({ end }) => end > current).length;
  return (
    <div ref={whole} className={styles['whole']}>
      <InterviewsHead
        shown={{
          // As the rail counts them: those not over, on the board or not.
          coming: coming.length + unplacedComing,
          // Those over that the page shows, so the line has a number where none is coming up.
          done: past.length + unplaced.length - unplacedComing,
          next,
          unplaced: unplaced.length,
          unplacedComing,
          calendars: read.calendars,
          empty,
        }}
        now={current}
        onReady={ready}
        onAdd={() => {
          setByHandOpen(true);
        }}
      />
      <PageBody>
        {empty ? (
          <EmptyInterviews />
        ) : (
          <div className={styles['body']}>
            <div ref={page} className={styles['page']}>
              {coming.length > 0 && onBoard('Coming up', coming)}
              {past.length > 0 && onBoard('Past', past)}
              {unplaced.length > 0 && (
                <NotOnYourBoard
                  interviews={unplaced}
                  applications={read.applications}
                  now={current}
                  choosing={changing}
                  failed={failedIn(unplaced.map(({ uid }) => uid))}
                  onAdd={(interview) => {
                    setAddFor(interview);
                    setAddOpen(true);
                  }}
                  onOpen={open}
                  onChoose={(interview, application) => void choose(interview, application)}
                  onClose={close}
                  onDismiss={(interview) => void dismiss(interview)}
                />
              )}
            </div>
            <InterviewWeeks marked={marked} now={current} />
          </div>
        )}
      </PageBody>
      {addFor !== undefined && (
        <AddApplication
          isOpen={addOpen}
          add={adding.add}
          start={startFrom(addFor, current)}
          onAdded={(record) => void added(addFor, record)}
          onClose={() => {
            setAddOpen(false);
          }}
          now={now}
        />
      )}
      <AddInterview
        isOpen={byHandOpen}
        applications={read.applications}
        add={(interview) => byHand.add(interview)}
        adding={adding}
        onAdded={addedByHand}
        onClose={() => {
          setByHandOpen(false);
        }}
        now={now}
      />
      {editing !== undefined && (
        <EditInterview
          isOpen={editOpen}
          listed={editing}
          applications={read.applications}
          edit={(uid, given) => byHand.edit(uid, given)}
          onSaved={(given) => {
            edited(editing.interview.uid, given);
          }}
          onClose={() => {
            setEditOpen(false);
          }}
          now={now}
        />
      )}
      <Toasts />
    </div>
  );
}
