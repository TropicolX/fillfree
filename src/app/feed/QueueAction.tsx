import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { ERRORS, withCode } from '../../errors/errors';
import { ErrorCode, ShownAt } from '../../errors/Failure';
import { onlyGoesOn } from '../../boards/new-grad';
import { whereToApply } from '../../jobs/employer-page';
import type { Job } from '../../jobs/job';
import { logger } from '../../lib/logger';
import type { QueueItem } from '../../queue/item';
import { queueable } from '../../queue/rules';
import { Button, ButtonLink } from '../../ui/components/Button';
import moment from '../../ui/components/moment.module.css';
import ways from '../../ui/components/row-ways.module.css';
import { showToast } from '../../ui/components/Toast';
import type { QueueActions } from '../applications/queue-actions';
import { ALREADY_STARTED } from '../applications/use-taking-out';
import { hrefOf } from '../router';
import styles from './feed.module.css';

/**
 * Whether the queue offers the job at all: its application page is known and can be queued, and
 * the queue isn't done with it.
 */
export function queueOffered(job: Job, queued: QueueItem['state'] | undefined): boolean {
  const address = whereToApply(job);
  // The queue goes to an address it knows, with leave to be there.
  if (address === undefined || onlyGoesOn(address)) return false;
  return queueable(address).ok && queued !== 'ended';
}

/** The queue, as a job's way into it uses it. */
export interface Queueing {
  /** Adds the job's application to the end of the queue. */
  add: (job: Job) => Promise<QueueItem>;
  /** Takes it out again, before it's started on. */
  takeOut: QueueActions['takeOut'];
}

/** The check of a job in the queue: popping in where a press just put it there. */
export function QueuedMark({ pops = false }: { pops?: boolean }) {
  return (
    <svg
      className={`${styles['queuedMark'] ?? ''} ${pops ? (moment['pop'] ?? '') : ''}`}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/*
 * A job's way into the agent's queue, in its row of the feed (SPEC 4.9): "Add to
 * queue" where its application page is known and can be queued, "In your queue" once it's in it,
 * with a toast and "Undo" as it goes in (DESIGN 7, "A job goes into the queue"). Adding starts
 * nothing: the person starts the queue on the Applications page, which "In your queue" goes to. A
 * job the queue is done with offers neither, so it's never applied to twice by the queue. In a row
 * it's a link before "Apply", on the best job's card always there; on the job's detail beside the list, a secondary button beside it; on
 * its head, a link after the white pill and "or".
 */
export function QueueAction({
  job,
  queued,
  queueing,
  look = 'row',
}: {
  job: Job;
  /** Where the job's application stands in the queue, if it's there. */
  queued: QueueItem['state'] | undefined;
  queueing: Queueing;
  look?: 'row' | 'best' | 'detail' | 'head';
}) {
  const way = useRef<HTMLDivElement>(null);
  const [adding, setAdding] = useState(false);
  // It went in at a press here, so its check pops and its words come in.
  const [arrived, setArrived] = useState(false);
  const [failed, setFailed] = useState(false);
  const shown = useContext(ShownAt);
  const isIn = queued !== undefined;
  if (isIn && adding) {
    setAdding(false);
    setArrived(true);
  }
  if (!isIn && arrived) setArrived(false);
  // Focus goes on from what was pressed to what comes in its place, once the queue is read again:
  // from the button, which took it along as it went, unless the person has moved on; and from
  // "Undo", whose toast has gone.
  const follow = useRef<'in' | 'out'>(undefined);
  useLayoutEffect(() => {
    if (follow.current !== (isIn ? 'in' : 'out')) return;
    const undone = follow.current === 'out';
    follow.current = undefined;
    if (undone || document.activeElement === document.body)
      way.current?.querySelector<HTMLElement>('a, button')?.focus();
  }, [isIn]);

  if (!queueOffered(job, queued)) return null;
  const variant = look === 'detail' ? 'secondary' : 'link';

  if (isIn) {
    const mark = <QueuedMark pops={arrived} />;
    return (
      <div
        ref={way}
        className={`${styles['way'] ?? ''} ${styles['queued'] ?? ''}`}
        data-arrived={arrived || undefined}
      >
        {look !== 'detail' && mark}
        <ButtonLink
          variant={variant}
          href={hrefOf('applications')}
          aria-label={`In your queue: ${job.title}`}
        >
          {look === 'detail' && mark}
          In your queue
        </ButtonLink>
      </div>
    );
  }

  const undo = async (item: QueueItem) => {
    follow.current = 'out';
    try {
      if ((await queueing.takeOut(item)) !== 'started') return;
      showToast({ text: ALREADY_STARTED });
    } catch (error) {
      logger.error('Jobs: a job just queued couldn’t be taken out of the queue', error);
      showToast({ text: withCode(ERRORS.queueRemoveUnkept), undo: () => undo(item) });
    }
    follow.current = undefined;
  };
  const press = () => {
    setAdding(true);
    setFailed(false);
    follow.current = 'in';
    // Kept, its press stays off until the queue is read again and its row says it's in, so a
    // second press can't add it twice; not, it says so.
    queueing.add(job).then(
      (item) => {
        showToast({ text: 'Added to your queue.', undo: () => undo(item) });
      },
      () => {
        follow.current = undefined;
        setAdding(false);
        setFailed(true);
      },
    );
  };
  const words = failed ? ERRORS.queueAddUnkept.words : 'Add to queue';
  // In a row, a link that shows as the row's in use, but while it's adding or says it couldn't.
  const later = look === 'row' && !adding && !failed;
  return (
    <div
      ref={way}
      className={later ? `${styles['way'] ?? ''} ${ways['later'] ?? ''}` : styles['way']}
    >
      <Button
        variant={variant}
        isDisabled={adding}
        // Its words first, so a press by voice of what's shown finds it (WCAG 2.5.3).
        aria-label={`${words}: ${job.title}`}
        onPress={press}
      >
        {words}
      </Button>
      {failed && <ErrorCode error={ERRORS.queueAddUnkept} {...shown} />}
    </div>
  );
}
