import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { KeptInterview } from '../../calendars/kept-interviews';
import { ERRORS, withCode } from '../../errors/errors';
import { logger } from '../../lib/logger';
import { saveFile } from '../../lib/save-file';
import type { Deleted } from '../../tracker/delete-application';
import type { ApplicationRecord } from '../../tracker/record';
import { GlideScope } from '../../ui/components/Glide';
import { Loading, Skeleton } from '../../ui/components/Skeleton';
import { useBriefly } from '../../ui/components/briefly';
import { showToast, Toasts } from '../../ui/components/Toast';
import { useLongWait } from '../../ui/components/long-wait';
import type { Live } from '../live';
import { PageBody } from '../PageHead';
import { hrefOf, useOpen } from '../router';
import shell from '../shell.module.css';
import { ApplicationDetail } from './ApplicationDetail';
import type { Opened, Reading } from './application-view';
import type { AllowanceToday } from './allowance-words';
import { AddApplication, type Adding } from './AddApplication';
import { csvName } from './applications-csv';
import { ApplicationsHead, type HeadShown } from './ApplicationsHead';
import { type Importing, useImport } from './ImportApplications';
import { type Card, STAGE_NAMES } from './board';
import { BoardSection } from './BoardSection';
import { type GoalServices, useHeadGoal } from './WeeklyGoal';
import { DueSteps } from './DueSteps';
import type { ApplicationChanges } from './application-changes';
import type { Moving } from './board-moves';
import type { StartAsking } from './BeforeStart';
import type { QueueActions } from './queue-actions';
import type { QueueControl } from './queue-control';
import type { PostingPeople, SiteLook } from './people-reads';
import type { WritingToThem } from './writing-to-them';
import type { Site } from '../../research/site';
import styles from './applications.module.css';
import { QueueSection, QueueUnread } from './QueueSection';
import type { Lined } from './queue-view';
import type { CardChanges } from './Interviews';
import { useTakingOut } from './use-taking-out';

/*
 * The Applications page (SPEC 4.9 and 4.11): the agent's queue as it works through it, while it
 * has anything in it, then the next steps due across applications, then the tracker's board of
 * every application. An application opens whole
 * in place of them, at its own address ("#/applications/<id>"), so back and bookmarks work for it.
 */

/** Deleting an application, and putting it back with "Undo" (`deleteApplication`). */
export interface Deleting {
  delete: (id: string) => Promise<Deleted | 'started' | 'gone'>;
  putBack: (deleted: Deleted) => Promise<void>;
}

/** Said where fillfree has started on it in the queue, as its run would only put it back. */
export const STARTED_IN_QUEUE =
  'fillfree has started on this one in your queue. Delete it once that’s over.';

/** The queue before it's read, or where it can't be: nothing to take out. */
const NONE: readonly Lined[] = [];

export function ApplicationsPage({
  queue,
  board,
  application,
  interviews,
  interviewChanges,
  moving,
  changes,
  control,
  actions,
  asking,
  allowance: readAllowance,
  stepsOpened = false,
  goal,
  adding,
  deleting,
  importing,
  csv,
  people,
  look,
  writing,
  save = (name, text) => {
    saveFile(name, text, 'text/csv');
  },
  now = Date.now,
}: {
  queue: Live<readonly Lined[] | 'unread' | undefined>;
  /** Every application as its card on the board, read again as they change (`boardView`). */
  board: Live<readonly Card[] | 'unread' | undefined>;
  /** Each application on its own page, kept read by its id (`applicationView`). */
  application: (id: string) => Live<Reading>;
  /** Each application's interviews on its page, kept read by its id (`interviewsView`). */
  interviews?: ((id: string) => Live<readonly KeptInterview[] | 'unread' | undefined>) | undefined;
  /** What changes an interview's card on an application's page ("Get ready", "How did it go?"). */
  interviewChanges?: CardChanges | undefined;
  /** Moving an application on the board, and putting it back with "Undo". */
  moving: Moving;
  /** What's changed on an application's own page. */
  changes: ApplicationChanges;
  /** Starting and stopping the queue. */
  control: QueueControl;
  /** The person's ways on with an application that needs them. */
  actions: QueueActions;
  /** What the queue asks before it starts. */
  asking: StartAsking;
  /** What's left of today's free allowance, read while the queue is off (`allowanceToday`). */
  allowance?: () => Promise<AllowanceToday>;
  /** The page was opened for "Next steps" (a reminder of several steps due). */
  stepsOpened?: boolean;
  /** The weekly goal, in the page's head, kept as it's set. */
  goal?: GoalServices;
  /** Adding an application by hand, and taking it off again with "Undo". */
  adding?: Adding;
  /** Deleting an application from its page, and putting it back with "Undo". */
  deleting?: Deleting;
  /** Importing applications from a CSV, and taking them off again with "Undo". */
  importing?: Importing;
  /** The CSV of every application (`applicationsCsv`), for "Download CSV". */
  csv?: () => Promise<string>;
  /** Who an application's posting names to reach, and its company's site (`postingPeople`). */
  people?: (opened: Opened) => Promise<PostingPeople>;
  /** Looks for people on a company's site, at the person's press (`lookingOnSites`). */
  look?: (site: Site) => Promise<SiteLook>;
  /** Writing to someone on an application, from their row on its page (`writingToThem`). */
  writing?: WritingToThem;
  /** Hands the browser a file to save. */
  save?: (name: string, text: string) => void;
  now?: () => number;
}) {
  const read = useSyncExternalStore(queue.subscribe, queue.value);
  const lined = typeof read === 'object' ? read : NONE;
  const cards = useSyncExternalStore(board.subscribe, board.value);
  const on = useSyncExternalStore(control.on.subscribe, control.on.value);
  const open = useOpen();
  const named = useRef<HTMLHeadingElement>(null);
  const before = useRef(open);
  // The application just closed, whose card takes focus back on the board.
  const [returning, setReturning] = useState<string>();
  const returned = useCallback(() => {
    setReturning(undefined);
  }, []);
  // The application just deleted from its page, till the board shows without it.
  const deleted = useRef<string>(undefined);
  const yours = useRef<HTMLHeadingElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  // Opening an application puts focus on its title; going back puts it on its card, where they
  // were, or on "Your applications" once it's deleted. A page opened at an application's address
  // leaves focus to the dashboard's heading.
  useEffect(() => {
    const was = before.current;
    before.current = open;
    if (was === open) return;
    if (open !== undefined) {
      deleted.current = undefined;
      named.current?.focus();
    } else if (was !== undefined && was !== deleted.current) setReturning(was);
  }, [open]);
  // Once the board is without it, as the last one's going puts the empty page's board in its
  // place. With a queue and nothing else there's no board, and the head keeps "Add an application".
  useEffect(() => {
    if (deleted.current === undefined || open !== undefined || typeof cards !== 'object') return;
    if (cards.some(({ id }) => id === deleted.current)) return;
    deleted.current = undefined;
    (yours.current ?? addButton.current)?.focus();
  }, [open, cards]);
  const remove = async ({ id }: ApplicationRecord, { delete: take, putBack }: Deleting) => {
    let taken: Awaited<ReturnType<Deleting['delete']>>;
    try {
      taken = await take(id);
    } catch (error) {
      logger.error('Applications: an application wasn’t deleted', error);
      showToast({ text: withCode(ERRORS.applicationUndeleted) });
      return false;
    }
    // Deleted already, as in another tab, its page says so.
    if (taken === 'gone') return false;
    if (taken === 'started') {
      showToast({ text: STARTED_IN_QUEUE });
      return false;
    }
    const back = taken;
    deleted.current = id;
    location.hash = hrefOf('applications');
    const undo = async () => {
      try {
        await putBack(back);
      } catch (error) {
        logger.error('Applications: a deleted application couldn’t be put back', error);
        showToast({ text: withCode(ERRORS.applicationUnreturned), undo, back: 'It’s back.' });
        return;
      }
      setReturning(id);
    };
    showToast({ text: 'Application deleted.', undo, back: 'It’s back.' });
    return true;
  };
  const [awake, setAwake] = useState<boolean>();
  // Asked again as it starts, as a Start may have just let fillfree keep it awake.
  useEffect(() => {
    if (!on) return;
    let gone = false;
    void control.keptAwake().then((kept) => {
      if (!gone) setAwake(kept);
    });
    return () => {
      gone = true;
    };
  }, [control, on]);
  // Read again each time the queue stops: what it used is gone from what's left.
  const [allowance, setAllowance] = useState<AllowanceToday | 'unread'>();
  useEffect(() => {
    if (on || readAllowance === undefined) return;
    let gone = false;
    readAllowance().then(
      (today) => {
        if (!gone) setAllowance(today);
      },
      (error: unknown) => {
        logger.error('Applications: what’s left of today’s allowance couldn’t be read', error);
        if (!gone) setAllowance('unread');
      },
    );
    return () => {
      gone = true;
    };
  }, [readAllowance, on]);
  const [, again] = useState(0);
  const current = now();
  // A rate limit's "carries on at" is true until then, and nothing in the queue changes when it
  // passes, so the page shows itself again at the earliest such time ahead.
  useEffect(() => {
    const ahead = lined.map(({ item }) => item.notBefore ?? 0).filter((at) => at > current);
    if (ahead.length === 0) return;
    const timer = setTimeout(
      () => {
        again((times) => times + 1);
      },
      Math.min(...ahead) - current,
    );
    return () => {
      clearTimeout(timer);
    };
  }, [lined, current]);
  // Read here, not in the head, which an open application takes off the page: it's read once.
  const headGoal = useHeadGoal(goal);
  const [addOpen, setAddOpen] = useState(false);
  const openAdd = () => {
    setAddOpen(true);
  };
  // Added: its card takes focus, and "Undo" takes it off again, focus going back to "Add an
  // application", which the head keeps with or without any.
  const added = (record: ApplicationRecord) => {
    setAddOpen(false);
    setReturning(record.id);
    const undo = async () => {
      try {
        await adding?.undo(record.id);
      } catch (error) {
        logger.error('Applications: an application added by hand wasn’t taken off again', error);
        showToast({ text: withCode(ERRORS.addUndone), undo });
        return;
      }
      addButton.current?.focus();
    };
    showToast({ text: `Added to ${STAGE_NAMES[record.stage]}.`, undo });
  };
  // One CSV at a time: a second press while it's made does nothing.
  const [making, setMaking] = useState(false);
  const [isCsvMade, saidMade] = useBriefly();
  const download = async (made: () => Promise<string>) => {
    setMaking(true);
    try {
      const name = csvName(now());
      save(name, await made());
      saidMade();
      showToast({ text: `CSV made: ${name}. Look for it in your browser’s downloads.` });
    } catch (error) {
      logger.error('Applications: the CSV of applications wasn’t made', error);
      showToast({ text: withCode(ERRORS.csvMade) });
    } finally {
      setMaking(false);
    }
  };
  const importButton = useRef<HTMLButtonElement>(null);
  const imports = useImport({
    importing,
    button: importButton,
    showsBoard: typeof cards === 'object' && cards.length > 0,
    onlyThese: (ids) => {
      const all = board.value();
      const these = new Set(ids);
      return typeof all === 'object' && all.every(({ id }) => these.has(id));
    },
    // "Import a CSV" stays in the head with none left, so focus goes back to it as it does with some.
    onEmptied: () => {
      importButton.current?.focus();
    },
    now,
  });
  const chooseFile = (files: FileList | null) => {
    imports.choose(files);
  };
  const { section, takeOut } = useTakingOut({
    lined,
    actions,
    // The section's gone; the head keeps "Add an application" with or without any.
    onEmptied: () => {
      addButton.current?.focus();
    },
  });
  const opened = open !== undefined;
  // All it shows is read first, the head's goal too: the head grows by its lines as it's read, and
  // would push down whatever showed under it before. The queue is waited for a moment only, as it
  // comes over the board: one that's slow, or can't be read, never holds up the board.
  const queueIsLong = useLongWait(read === undefined);
  const loading =
    cards === undefined || headGoal.goal === undefined || (read === undefined && !queueIsLong);
  const noCards = typeof cards === 'object' && cards.length === 0;
  const empty = !loading && noCards && typeof read === 'object' && lined.length === 0;
  // Those over stay in the queue's list, and are none of what's still to be sent.
  const toSend = lined.filter(({ item }) => item.state !== 'ended').length;
  const counted = ((): HeadShown => {
    if (loading) return 'loading';
    if (!noCards || toSend > 0) return cards;
    // With none on the board, there are none yet once the queue's read, whatever is over in it.
    return typeof read === 'object' ? 'empty' : 'unread';
  })();
  return (
    <>
      {/* An application's own page in the list's place, its head over its body; the list's body
          kept under it, hidden, so the board is as they left it when they're back. */}
      {opened ? (
        <ApplicationDetail
          key={open}
          id={open}
          application={application}
          interviews={interviews}
          interviewChanges={interviewChanges}
          heading={named}
          now={current}
          moving={moving}
          changes={changes}
          people={people}
          look={look}
          writing={writing}
          onDelete={deleting === undefined ? undefined : (record) => remove(record, deleting)}
        />
      ) : (
        <ApplicationsHead
          shown={counted}
          queued={toSend}
          now={current}
          goal={headGoal}
          {...(adding === undefined ? {} : { onAdd: openAdd, addButton })}
          {...(importing === undefined ? {} : { onImport: chooseFile, importButton })}
        />
      )}
      {/* The board's columns reach the window's foot, so a card can be dropped anywhere down them. */}
      <PageBody hidden={opened} fills={typeof cards === 'object'}>
        {loading ? (
          !opened && (
            <Loading label="Loading your applications">
              <div className={styles['loading']}>
                <Skeleton type="body" width="long" />
                <Skeleton type="small" width="medium" />
              </div>
            </Loading>
          )
        ) : empty ? (
          // The board as it will be: its columns, and what lands in the first two.
          !opened && (
            <GlideScope className={shell['sections']} ready>
              <BoardSection cards={[]} now={current} moving={moving} titleRef={yours} welcome />
            </GlideScope>
          )
        ) : (
          // Kept while an application is open, so the board is as they left it when they're back.
          // A section that grows or shrinks at a press moves the ones under it with it.
          <GlideScope className={shell['sections']} hidden={opened} ready>
            {read === undefined && (
              <Loading label="Loading your queue">
                <Skeleton type="body" width="long" />
              </Loading>
            )}
            {read === 'unread' && <QueueUnread />}
            {lined.length > 0 && (
              <QueueSection
                lined={lined}
                now={current}
                control={{ on, awake, onStart: control.start, onStop: control.stop }}
                actions={actions}
                asking={asking}
                allowance={allowance}
                section={section}
                onTakeOut={takeOut}
              />
            )}
            {typeof cards === 'object' && (
              <DueSteps cards={cards} now={current} changes={changes} opensHere={stepsOpened} />
            )}
            {/* With a queue and nothing else, the queue is the page. */}
            {(!noCards || lined.length === 0) && (
              <BoardSection
                cards={cards}
                now={current}
                moving={moving}
                titleRef={yours}
                welcome={noCards}
                alone={typeof read === 'object' && lined.length === 0}
                returning={returning}
                onReturned={returned}
                {...(csv === undefined || noCards || cards === 'unread'
                  ? {}
                  : {
                      csv: {
                        isMaking: making,
                        isMade: isCsvMade,
                        onDownload: () => void download(csv),
                      },
                    })}
              />
            )}
          </GlideScope>
        )}
      </PageBody>
      {adding !== undefined && (
        <AddApplication
          isOpen={addOpen}
          add={adding.add}
          onAdded={added}
          onClose={() => {
            setAddOpen(false);
          }}
          now={now}
        />
      )}
      {imports.sheet}
      <Toasts />
    </>
  );
}
