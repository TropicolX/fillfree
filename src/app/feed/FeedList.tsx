import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { foundOnName } from '../../feed/names';
import { STRONG_FIT, WEAK_FIT } from '../../jobs/fit/fit';
import type { Job } from '../../jobs/job';
import type { QueueItem } from '../../queue/item';
import type { Card } from '../applications/board';
import { FitScore } from '../../ui/components/Progress';
import { CompanyMark } from '../CompanyMark';
import { ApplyAction } from './ApplyAction';
import type { FitScores } from './fit-scores';
import { QueueAction } from './QueueAction';
import { SentAction } from './SentAction';
import ways from '../../ui/components/row-ways.module.css';
import styles from './feed.module.css';
import { useWindowed } from './window';
import { DOT } from '../../lib/text';
import { payShort, postedWords } from './job-words';

/*
 * The feed's jobs as a list (SPEC 4.3): the job's fit against the profile in use, where
 * there's a profile to measure, the job, who and where, each source it's on with a link back to
 * its listing there (as some sources' terms ask), and "New" on those first kept since the person
 * last looked; then what it pays and when it was posted. Only the rows near the screen are drawn,
 * and their fits worked out as they are.
 */

/** No scores, where there's no profile to measure against. */
const NO_SCORES = () => () => undefined;

/** A row's height, in pixels, as the tokens set it, so the list can tell where each row is. */
function rowHeight(): number {
  const set = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--feed-row'),
  );
  return Number.isFinite(set) && set > 0 ? set : 96;
}

const BOARDS = new Intl.ListFormat('en-GB', { type: 'conjunction' });

/**
 * What it pays and when it was posted, at the row's end (DESIGN 7, "Pay and when it was
 * posted"): each where it's known, and nothing where neither is.
 */
function Figures({ job: { pay, postedAt }, readAt }: { job: Job; readAt: number }) {
  if (pay === undefined && postedAt === undefined) return null;
  return (
    <div className={styles['figures']}>
      {pay !== undefined && <p className={styles['pay']}>{payShort(pay)}</p>}
      {postedAt !== undefined && (
        <p className={styles['posted']}>{postedWords(postedAt, readAt)}</p>
      )}
    </div>
  );
}

/** Each board the job is on, by name, as a list in words, each name a link to its listing there. */
function FoundOn({ job }: { job: Job }) {
  const listed = [job, ...job.alsoOn];
  // The names, in order, between the list's own words: the nth name is the nth board's.
  const parts = BOARDS.formatToParts(listed.map(foundOnName));
  const names = parts.filter(({ type }) => type === 'element');
  return (
    <>
      {parts.map((part) => {
        if (part.type === 'literal') return part.value;
        const { source, sourceId, listing } = listed[names.indexOf(part)] ?? job;
        return (
          <a
            key={`${source}|${sourceId}`}
            href={listing}
            target="_blank"
            rel="noreferrer"
            className={styles['source']}
          >
            {part.value}
            {/* It's a link, and it leaves for the board: said by the arrow, as colour can't. */}
            <svg className={styles['away']} viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 18 18 6M8 6h10v10" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
        );
      })}
    </>
  );
}

export function FeedList({
  jobs,
  since,
  readAt,
  find,
  queued,
  sent,
  add,
  scores,
  fitColumn = false,
  addressOf,
  current,
  focusOn,
  onFocused,
}: {
  jobs: readonly Job[];
  /** The person's last look: the jobs kept after it say "New". None do where it's undefined. */
  since?: number | undefined;
  /** When the jobs were read, that each one's age is counted back from. */
  readAt: number;
  /** Where each job's detail is, its title a link there. */
  addressOf: (id: string) => string;
  /** The job open beside the list, shown as chosen. */
  current?: string | undefined;
  /** A job whose title takes focus once its row is drawn: the one just closed. */
  focusOn?: string | undefined;
  /** Says the job's title has taken focus, or that it has no row to take it. */
  onFocused?: () => void;
  /** Each job's fit against the profile in use; none where there's no profile to measure. */
  scores?: FitScores | undefined;
  /** Whether the rows keep a column for the fits: not once every job is worked out and none has one. */
  fitColumn?: boolean;
  /** Looks for a job's own page on the employers' boards, and keeps what's found. */
  find: (job: Job) => Promise<unknown>;
  /** Where each job's application stands in the queue, by the job's ID, if it's there. */
  queued: ReadonlyMap<string, QueueItem['state']>;
  /** Each job's application that has gone, by the job's ID: where it stands takes the ways' place. */
  sent: ReadonlyMap<string, Pick<Card, 'id' | 'stage'>>;
  /** Adds a job's application to the end of the queue. */
  add: (job: Job) => Promise<unknown>;
}) {
  const list = useRef<HTMLOListElement>(null);
  // Read once, as the list first draws: the tokens don't change under it.
  const [height] = useState(rowHeight);
  const { from, to } = useWindowed(list, jobs.length, height);
  useEffect(() => {
    void scores?.ask(jobs.slice(from, to));
  }, [scores, jobs, from, to]);
  // Drawn again as more scores are in.
  useSyncExternalStore(scores?.subscribe ?? NO_SCORES, scores?.version ?? (() => 0));
  // Back from a job, its title takes focus where its row is drawn, without moving the list: the
  // list is put back where it was first.
  useEffect(() => {
    if (focusOn === undefined) return;
    const at = jobs.findIndex(({ id }) => id === focusOn);
    if (at !== -1 && (at < from || at >= to)) return;
    list.current
      ?.querySelector<HTMLElement>(`a[href="${CSS.escape(addressOf(focusOn))}"]`)
      ?.focus({ preventScroll: true });
    onFocused?.();
  }, [focusOn, jobs, from, to, addressOf, onFocused]);
  return (
    <ol
      ref={list}
      className={styles['list']}
      aria-label="Jobs"
      style={{ height: jobs.length * height }}
    >
      {jobs.slice(from, to).map((job, at) => {
        const index = from + at;
        const score = scores?.of(job.id);
        const gone = sent.get(job.id);
        return (
          <li
            key={job.id}
            className={[styles['row'], ways['row'], job.id === current ? styles['current'] : '']
              .join(' ')
              .trim()}
            style={{ top: index * height }}
            aria-setsize={jobs.length}
            aria-posinset={index + 1}
          >
            {fitColumn && (
              <div className={styles['fit']}>
                {score !== undefined && (
                  <FitScore
                    score={score}
                    strong={score >= STRONG_FIT}
                    weak={score < WEAK_FIT}
                    size="row"
                  />
                )}
              </div>
            )}
            <CompanyMark company={job.company} />
            <div className={styles['job']}>
              <p className={styles['title']}>
                {since !== undefined && job.createdAt > since && (
                  <span className={styles['new']}>New</span>
                )}
                <a
                  href={addressOf(job.id)}
                  className={styles['open']}
                  data-own-focus
                  aria-current={job.id === current ? 'page' : undefined}
                >
                  {job.title}
                </a>
              </p>
              <p className={styles['meta']}>
                <span className={styles['where']}>
                  <span className={styles['company']}>{job.company}</span>
                  {job.place !== '' && `${DOT}${job.place}`}
                </span>
                <span className={styles['via']}>
                  {`${DOT}via `}
                  <FoundOn job={job} />
                </span>
              </p>
            </div>
            <Figures job={job} readAt={readAt} />
            <div className={styles['ways']}>
              {gone === undefined ? (
                <>
                  <QueueAction job={job} queued={queued.get(job.id)} add={add} />
                  <ApplyAction job={job} find={find} />
                </>
              ) : (
                <SentAction sent={gone} title={job.title} />
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
