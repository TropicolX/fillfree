import { useEffect, useState, useSyncExternalStore } from 'react';
import { Highlighter } from '../../ui/components/Brand';
import { Skeleton } from '../../ui/components/Skeleton';
import { EmptyState } from '../../ui/components/States';
import type { Live } from '../live';
import type { AllowanceToday } from './allowance-words';
import type { StartAsking } from './BeforeStart';
import type { QueueActions } from './queue-actions';
import type { QueueControl } from './queue-control';
import styles from './applications.module.css';
import { QueueSection } from './QueueSection';
import type { Lined } from './queue-view';

/*
 * The Applications page (SPEC 4.9 and 4.11): the agent's queue as it works through it.
 */

export function ApplicationsPage({
  queue,
  control,
  actions,
  asking,
  allowance: readAllowance,
  now = Date.now,
}: {
  queue: Live<readonly Lined[] | undefined>;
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
  if (lined === undefined) {
    return (
      <div className={styles['loading']} aria-busy="true" aria-label="Loading your applications">
        <Skeleton type="body" width="long" />
        <Skeleton type="small" width="medium" />
      </div>
    );
  }
  if (lined.length === 0) {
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
    <QueueSection
      lined={lined}
      now={current}
      control={{ on, awake, onStart: control.start, onStop: control.stop }}
      actions={actions}
      asking={asking}
      allowance={allowance}
    />
  );
}
