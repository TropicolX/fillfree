import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Highlighter } from '../../ui/components/Brand';
import { Skeleton } from '../../ui/components/Skeleton';
import { EmptyState } from '../../ui/components/States';
import { Toasts } from '../../ui/components/Toast';
import type { Live } from '../live';
import { useOpen } from '../router';
import shell from '../shell.module.css';
import { ApplicationDetail } from './ApplicationDetail';
import type { Reading } from './application-view';
import type { AllowanceToday } from './allowance-words';
import type { Card } from './board';
import { BoardSection } from './BoardSection';
import type { GoalServices } from './WeeklyGoal';
import { DueSteps } from './DueSteps';
import type { ApplicationChanges } from './application-changes';
import type { Moving } from './board-moves';
import type { StartAsking } from './BeforeStart';
import type { QueueActions } from './queue-actions';
import type { QueueControl } from './queue-control';
import styles from './applications.module.css';
import { QueueSection } from './QueueSection';
import type { Lined } from './queue-view';

/*
 * The Applications page (SPEC 4.9 and 4.11): the agent's queue as it works through it, while it
 * has anything in it, then the next steps due across applications, then the tracker's board of
 * every application. An application opens whole
 * in place of them, at its own address ("#/applications/<id>"), so back and bookmarks work for it.
 */

export function ApplicationsPage({
  queue,
  board,
  application,
  moving,
  changes,
  control,
  actions,
  asking,
  allowance: readAllowance,
  stepsOpened = false,
  goal,
  now = Date.now,
}: {
  queue: Live<readonly Lined[] | undefined>;
  /** Every application as its card on the board, read again as they change (`boardView`). */
  board: Live<readonly Card[] | 'unread' | undefined>;
  /** Each application on its own page, kept read by its id (`applicationView`). */
  application: (id: string) => Live<Reading>;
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
  /** The weekly goal at the head of the board, kept as it's set. */
  goal?: GoalServices;
  now?: () => number;
}) {
  const lined = useSyncExternalStore(queue.subscribe, queue.value);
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
  // Opening an application puts focus on its title; going back puts it on its card, where they
  // were. A page opened at an application's address leaves focus to the dashboard's heading.
  useEffect(() => {
    const was = before.current;
    before.current = open;
    if (was === open) return;
    if (open !== undefined) named.current?.focus();
    else if (was !== undefined) setReturning(was);
  }, [open]);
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
  const [allowance, setAllowance] = useState<AllowanceToday>();
  useEffect(() => {
    if (on || readAllowance === undefined) return;
    let gone = false;
    readAllowance().then(
      (today) => {
        if (!gone) setAllowance(today);
      },
      // What can't be read isn't said: the queue starts all the same.
      () => undefined,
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
    const ahead = (lined ?? []).map(({ item }) => item.notBefore ?? 0).filter((at) => at > current);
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
  const opened = open !== undefined;
  // With nothing queued, whether the page is empty waits on the board.
  const loading = lined === undefined || (lined.length === 0 && cards === undefined);
  const empty = !loading && lined.length === 0 && typeof cards === 'object' && cards.length === 0;
  return (
    <>
      {opened && (
        <ApplicationDetail
          key={open}
          id={open}
          application={application}
          heading={named}
          now={current}
          moving={moving}
          changes={changes}
        />
      )}
      {loading ? (
        !opened && (
          <div
            className={styles['loading']}
            aria-busy="true"
            aria-label="Loading your applications"
          >
            <Skeleton type="body" width="long" />
            <Skeleton type="small" width="medium" />
          </div>
        )
      ) : empty ? (
        !opened && (
          <EmptyState
            title={
              <>
                no applications <Highlighter size="title">yet.</Highlighter>
              </>
            }
          >
            every application fillfree helps with lands here, and you can add your own.
          </EmptyState>
        )
      ) : (
        // Kept while an application is open, so the board is as they left it when they're back.
        <div className={shell['sections']} hidden={opened}>
          {lined.length > 0 && (
            <QueueSection
              lined={lined}
              now={current}
              control={{ on, awake, onStart: control.start, onStop: control.stop }}
              actions={actions}
              asking={asking}
              allowance={allowance}
            />
          )}
          {typeof cards === 'object' && (
            <DueSteps cards={cards} now={current} changes={changes} opensHere={stepsOpened} />
          )}
          {(typeof cards !== 'object' || cards.length > 0) && (
            <BoardSection
              cards={cards}
              now={current}
              moving={moving}
              returning={returning}
              onReturned={returned}
              {...(goal === undefined ? {} : { goal })}
            />
          )}
        </div>
      )}
      <Toasts />
    </>
  );
}
