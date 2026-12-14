import { useContext, useState } from 'react';
import { ERRORS } from '../../errors/errors';
import { ErrorCode, ShownAt } from '../../errors/Failure';
import { whereToApply } from '../../jobs/employer-page';
import type { Job } from '../../jobs/job';
import type { QueueItem } from '../../queue/item';
import { queueable } from '../../queue/rules';
import { Button } from '../../ui/components/Button';
import styles from './feed.module.css';

/*
 * A job's way into the agent's queue, in its row of the feed (SPEC 4.9): "Add to
 * queue" where its application page is known and can be queued, "In your queue" once it's in it.
 * Adding starts nothing: the person starts the queue on the Applications page. A job the queue
 * is done with offers neither, so it's never applied to twice by the queue. On the job's detail
 * it's a secondary button beside "Apply".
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
  look?: 'row' | 'detail';
}) {
  const [adding, setAdding] = useState(false);
  const [failed, setFailed] = useState(false);
  const shown = useContext(ShownAt);
  const address = whereToApply(job);
  if (address === undefined || !queueable(address).ok || queued === 'ended') return null;
  if (queued !== undefined) return <p className={styles['queued']}>In your queue</p>;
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
  return (
    <div className={styles['way']}>
      {look === 'detail' ? (
        <Button variant="secondary" isDisabled={adding} aria-label={label} onPress={press}>
          {words}
        </Button>
      ) : (
        <button
          type="button"
          className={styles['apply']}
          disabled={adding}
          aria-label={label}
          onClick={press}
        >
          {words}
        </button>
      )}
      {failed && <ErrorCode error={ERRORS.queueAddUnkept} {...shown} />}
    </div>
  );
}
