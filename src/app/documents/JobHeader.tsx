import { useId } from 'react';
import type { Job } from '../../jobs/job';
import feed from '../feed/feed.module.css';
import { useThingTitle } from '../PageHead';
import { ThingHead, ThingPage } from '../ThingHead';
import { hrefOf } from '../router';
import { DOT } from '../../lib/text';

/* What a job's pages on the Documents page share: the job named, and its absence. */

/** Where the job is: its company and place, as its detail says them. */
export const jobFacts = (job: Job): string => [job.company, job.place].filter(Boolean).join(DOT);

/** The job named as its detail names it, under what the page is of it: "Your resume for". */
export function JobNamed({ of, job }: { of: string; job: Job }) {
  const titled = useThingTitle();
  return (
    <header className={feed['named']}>
      <span className={feed['eyebrow']}>{of}</span>
      <h2 ref={titled} tabIndex={-1} className={feed['detailTitle']}>
        {job.title}
      </h2>
      <p className={feed['detailMeta']}>{jobFacts(job)}</p>
    </header>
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
