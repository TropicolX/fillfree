import { useContext, useState } from 'react';
import { ERRORS } from '../../errors/errors';
import { ErrorCode, ShownAt } from '../../errors/Failure';
import { whereToApply } from '../../jobs/employer-page';
import type { Job } from '../../jobs/job';
import type { QueueItem } from '../../queue/item';
import { queueable } from '../../queue/rules';
import { Button } from '../../ui/components/Button';
import ways from '../../ui/components/row-ways.module.css';
import styles from './feed.module.css';

/**
 * Whether the queue offers the job at all: its application page is known and can be queued, and
 * the queue isn't done with it.
 */
export function queueOffered(job: Job, queued: QueueItem['state'] | undefined): boolean {
  const address = whereToApply(job);
  return address !== undefined && queueable(address).ok && queued !== 'ended';
}

/*
 * A job's way into the agent's queue, in its row of the feed (SPEC 4.9): "Add to
 * queue" where its application page is known and can be queued, "In your queue" once it's in it.
 * Adding starts nothing: the person starts the queue on the Applications page. A job the queue
 * is done with offers neither, so it's never applied to twice by the queue. In a row it's a link
 * before "Apply"; on the job's detail beside the list, a secondary button beside it; on its head, a
 * link after the white pill and "or".
 */
export function QueueAction({
  job,
  queued,
  add,
  look = 'row',
}: {
  job: Job;
  /** Where the job's application stands in the queue, if it's there. */
  queued: QueueItem['state'] | undefined;
  /** Adds the job's application to the end of the queue. */
  add: (job: Job) => Promise<unknown>;
  look?: 'row' | 'detail' | 'head';
}) {
  const [adding, setAdding] = useState(false);
  const [failed, setFailed] = useState(false);
  const shown = useContext(ShownAt);
  if (!queueOffered(job, queued)) return null;
  if (queued !== undefined) {
    return (
      <p
        className={
          look === 'head'
            ? `${styles['queued'] ?? ''} ${styles['queuedHead'] ?? ''}`
            : styles['queued']
        }
      >
        In your queue
      </p>
    );
  }
  const words = failed ? ERRORS.queueAddUnkept.words : 'Add to queue';
  // Its words first, so a press by voice of what's shown finds it (WCAG 2.5.3).
  const label = `${words}: ${job.title}`;
  const press = () => {
    setAdding(true);
    setFailed(false);
    // Kept, its press stays off until the queue is read again and its row says it's in, so a
    // second press can't add it twice; not, it says so.
    add(job).then(
      () => undefined,
      () => {
        setAdding(false);
        setFailed(true);
      },
    );
  };
  // In a row, a link that shows as the row's in use, but while it's adding or says it couldn't.
  const later = look === 'row' && !adding && !failed;
  return (
    <div className={later ? `${styles['way'] ?? ''} ${ways['later'] ?? ''}` : styles['way']}>
      <Button
        variant={look === 'detail' ? 'secondary' : 'link'}
        isDisabled={adding}
        aria-label={label}
        onPress={press}
      >
        {words}
      </Button>
      {failed && <ErrorCode error={ERRORS.queueAddUnkept} {...shown} />}
    </div>
  );
}
