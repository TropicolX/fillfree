import { useId } from 'react';
import type { Job } from '../../jobs/job';
import { useThingTitle } from '../PageHead';
import { ThingHead, ThingPage } from '../ThingHead';
import { hrefOf } from '../router';
import { DOT } from '../../lib/text';
import { figure } from '../../lib/written-in';
import styles from './documents-page.module.css';

/* What a job's pages on the Documents page share: the job's facts, the figure, and its absence. */

/** Where the job is: its company and place, as its detail says them. */
export const jobFacts = (job: Job): string => [job.company, job.place].filter(Boolean).join(DOT);

/**
 * A document's one number, its head's figure, at the band's right and level with the title: how
 * many in the head's display type, what of after them in the lead's type ("33 words", "1 page"),
 * and how it's set under them in the ground's muted small type.
 */
export function JobFigure({
  count,
  of,
  set,
}: {
  count: number;
  /** What's counted, as many of it as there are: "words", "page". */
  of: string;
  /** How it's set: "Plain · A4 · 1 page"; none where it can't be. */
  set: string | undefined;
}) {
  return (
    <div className={styles['figure']}>
      <p className={styles['count']}>
        <span className={styles['number']}>{figure(count)}</span> {of}
      </p>
      {set !== undefined && <p className={styles['set']}>{set}</p>}
    </div>
  );
}

/**
 * A job that's gone from the feed, as a thing's page says it (DESIGN 7, "A thing's head"): in its
 * head, with the way back to Documents, and no body.
 */
export function JobGone() {
  const named = useId();
  const titled = useThingTitle();
  return (
    <ThingPage
      page="Documents"
      named={named}
      head={
        <ThingHead
          back={{ href: hrefOf('documents'), words: 'Back to Documents' }}
          title="That job isn’t here"
          titleId={named}
          titleRef={titled}
          facts={<p>It may have gone from your feed.</p>}
        />
      }
    />
  );
}
