import { useEffect, useState, useSyncExternalStore } from 'react';
import { Highlighter } from '../../ui/components/Brand';
import { Skeleton } from '../../ui/components/Skeleton';
import { EmptyState } from '../../ui/components/States';
import { Toasts } from '../../ui/components/Toast';
import type { Live } from '../live';
import shell from '../shell.module.css';
import type { AllowanceToday } from './allowance-words';
import type { Card } from './board';
import { BoardSection } from './BoardSection';
import type { Moving } from './board-moves';
import type { StartAsking } from './BeforeStart';
import type { QueueActions } from './queue-actions';
import type { QueueControl } from './queue-control';
import styles from './applications.module.css';
import { QueueSection } from './QueueSection';
import type { Lined } from './queue-view';

/*
 * The Applications page (SPEC 4.9 and 4.11): the agent's queue as it works through it, while it
 * has anything in it, then the tracker's board of every application.
 */

export function ApplicationsPage({
  queue,
  board,
  moving,
  control,
  actions,
  asking,
  allowance: readAllowance,
  now = Date.now,
}: {
  queue: Live<readonly Lined[] | undefined>;
  /** Every application as its card on the board, read again as they change (`boardView`). */
  board: Live<readonly Card[] | 'unread' | undefined>;
  /** Moving an application on the board, and putting it back with "Undo". */
  moving: Moving;
  /** Starting and stopping the queue. */
  control: QueueControl;
  /** The person's ways on with an application that needs them. */
  actions: QueueActions;
  /** What the queue asks before it starts. */
  asking: StartAsking;
  /** What's left of today's free allowance, read while the queue is off (`allowanceToday`). */
  allowance?: () => Promise<AllowanceToday>;
  now?: () => number;
}) {
  const lined = useSyncExternalStore(queue.subscribe, queue.value);
  const cards = useSyncExternalStore(board.subscribe, board.value);
  const on = useSyncExternalStore(control.on.subscribe, control.on.value);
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
  // With nothing queued, whether the page is empty waits on the board.
  if (lined === undefined || (lined.length === 0 && cards === undefined)) {
    return (
      <div className={styles['loading']} aria-busy="true" aria-label="Loading your applications">
        <Skeleton type="body" width="long" />
        <Skeleton type="small" width="medium" />
      </div>
    );
  }
  if (lined.length === 0 && typeof cards === 'object' && cards.length === 0) {
    return (
      <EmptyState
        title={
          <>
            no applications <Highlighter size="title">yet.</Highlighter>
          </>
        }
      >
        every application fillfree helps with lands here, and you can add your own.
      </EmptyState>
    );
  }
  return (
    <div className={shell['sections']}>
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
      {(typeof cards !== 'object' || cards.length > 0) && (
        <BoardSection cards={cards} now={current} moving={moving} />
      )}
      <Toasts />
    </div>
  );
}
