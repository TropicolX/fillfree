import { type ReactNode, useEffect, useRef, useState } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { STRONG_FIT, WEAK_FIT } from '../../jobs/fit/fit';
import type { Others, RowOf } from '../../job-board/job-list';
import type { ListedJob, Said } from '../../job-board/listed';
import type { Job } from '../../jobs/job';
import type { QueueItem } from '../../queue/item';
import { type Card, STAGE_NAMES } from '../applications/board';
import { FitScore } from '../../ui/components/Progress';
import { useGlide } from '../../ui/components/Glide';
import { opensHere } from '../../ui/opens-here';
import type { FitPoint } from '../../jobs/fit/fit';
import { logoOfJob } from '../../job-board/logo-packs';
import { CompanyMark } from '../CompanyMark';
import { ApplyAction } from './ApplyAction';
import { FoundOn, listedIn } from './FoundOn';
import { whyFits } from './fit-words';
import { MarkedPoint } from './FitView';
import { QueueAction, QueuedMark, queueOffered, type Queueing } from './QueueAction';
import { SentAction } from './SentAction';
import ways from '../../ui/components/row-ways.module.css';
import styles from './feed.module.css';
import { DOT } from '../../lib/text';
import { movingOnRow, othersWords, payShort, placesWords, postedWords } from './job-words';

/*
 * The feed's jobs as a list (SPEC 4.3): the job's fit against the profile in use, where
 * there's a profile to measure, the job, who and where, each source it's on with a link back to
 * its listing there (as some sources' terms ask), and "New" on those first kept since the person
 * last looked; in how many more places it is, as a job has one row for all of them (DESIGN 7, "One
 * row for a job in many places"); then what it pays and when it was posted, and its ways. Beside an
 * open job, the rows are for picking one, without their ways (DESIGN 7, "Beside an open job"). It's
 * one page of them, their fits worked out as they're drawn (DESIGN 7, "The jobs in pages"). The best
 * of them has a taller card (DESIGN 7, "The best job set as the best job"). What a press changes
 * about them moves (DESIGN 5.4, "The jobs list moves with its search").
 */

const NOWHERE_KNOWN: readonly string[] = [];
const NO_WHY: readonly FitPoint[] = [];

/**
 * A row's height, in pixels, as the tokens set it, so the list can tell where each row is, and how
 * much more the best job's card takes, with the gap under it.
 */
function heights(): { row: number; more: number } {
  const style = getComputedStyle(document.documentElement);
  const read = (token: string, otherwise: number) => {
    const set = Number.parseFloat(style.getPropertyValue(token));
    return Number.isFinite(set) && set > 0 ? set : otherwise;
  };
  const row = read('--feed-row', 96);
  return { row, more: read('--feed-best', 144) + read('--space-2', 8) - row };
}

/** The check before what speaks for a job. */
function Check({ className }: { className: string | undefined }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * What a job's posting says of a visa and moving, on a line of its own under who and where, as so
 * few do: checked where it offers something, and muted where all it says is no, or where it says
 * nothing and its employer could sponsor one. Then the language it asks for that isn't theirs
 * (DESIGN 7, "The language a job needs").
 */
function Moving({
  said,
  theirs,
  asksFor,
}: {
  said: Said | undefined;
  theirs: readonly string[];
  asksFor: string | undefined;
}) {
  const words = movingOnRow(said, theirs);
  if (words === '' && asksFor === undefined) return null;
  const offers = said?.visa === 'yes' || said?.relocation === true;
  return (
    <p className={styles['moving']} data-offers={offers || undefined}>
      {offers && <Check className={styles['movingMark']} />}
      <span>
        {words}
        {asksFor !== undefined && (
          <span className={styles['asksFor']}>
            {`${words === '' ? '' : DOT}Asks for ${asksFor}`}
          </span>
        )}
      </span>
    </p>
  );
}

/**
 * In how many more places a row's job is, a link to the list of them, after its own; or in how many
 * in all, its own among them, where the row has no room for that.
 */
function OtherPlaces({
  job,
  others,
  address,
  onOpen,
}: {
  job: Job;
  others: Others;
  address: string;
  onOpen: () => void;
}) {
  const afterItsOwn = job.place !== '' && others.places > 0;
  return (
    <span className={styles['morePlaces']}>
      {afterItsOwn ? <span className={styles['withPlace']}>{'\u00a0and\u00a0'}</span> : DOT}
      {afterItsOwn && <span className={styles['forPlace']}>{DOT}</span>}
      <a
        href={address}
        className={styles['source']}
        onClick={(event) => {
          if (opensHere(event)) onOpen();
        }}
      >
        <span className={afterItsOwn ? styles['withPlace'] : undefined}>{othersWords(others)}</span>
        {afterItsOwn && (
          <span className={styles['forPlace']}>{placesWords(others, job.place)}</span>
        )}
        <VisuallyHidden elementType="span">{` for ${job.title} at ${job.company}`}</VisuallyHidden>
      </a>
    </span>
  );
}

/** Why the best job fits, in one line on its card, with a check before it as its page has. */
function Why({ fits }: { fits: readonly FitPoint[] }) {
  const point = whyFits(fits);
  if (point === undefined) return null;
  return (
    <p className={styles['why']}>
      <Check className={styles['whyMark']} />
      <span>
        <MarkedPoint point={point} />
      </span>
    </p>
  );
}

/**
 * What it pays and when it was posted, at the row's end (DESIGN 7, "Pay and when it was
 * posted"): each where it's known, and nothing where neither is.
 */
function Figures({ job: { pay, postedAt }, readAt }: { job: Job; readAt: number }) {
  if (pay === undefined && postedAt === undefined) return null;
  return (
    <div className={styles['figures']} data-glide data-fades-out>
      {pay !== undefined && <p className={styles['pay']}>{payShort(pay)}</p>}
      {postedAt !== undefined && (
        <p className={styles['posted']}>{postedWords(postedAt, readAt)}</p>
      )}
    </div>
  );
}

/**
 * Where a job already sent or queued stands, in the pay's place at a row's end beside an open job,
 * as its ways would say it: its "Open it" is the pane's (DESIGN 7, "Beside an open job").
 */
function Standing({ children }: { children: ReactNode }) {
  return (
    <div className={styles['figures']} data-glide>
      <p className={styles['standing']}>{children}</p>
    </div>
  );
}

export function FeedList({
  rows,
  before,
  count,
  theirs = NOWHERE_KNOWN,
  foundOn,
  readAt,
  find,
  queued,
  sent,
  queueing,
  best,
  why = NO_WHY,
  fitColumn = false,
  addressOf,
  placesAddress,
  onPlaces,
  current,
  picking = false,
  focusOn,
  onFocused,
}: {
  /** This page's jobs, each with its fit where it has one, and whether it's new. */
  rows: readonly RowOf[];
  /** How many are on the pages before it. */
  before: number;
  /** How many rows are on every page. */
  count: number;
  /** The countries they can work in as they are, as far as is known. */
  theirs?: readonly string[];
  /** The board they look for jobs on, by its name in "Found on", where they chose one. */
  foundOn?: string | undefined;
  /** When the jobs were read, that each one's age is counted back from. */
  readAt: number;
  /** Where each job's detail is, its title a link there. */
  addressOf: (id: string) => string;
  /** The list of a job's places, each with its row, and says that a press opens it here. */
  placesAddress: (job: ListedJob) => string;
  onPlaces: () => void;
  /** The job open beside the list, shown as chosen. */
  current?: string | undefined;
  /** Whether a job is open beside the list, whose rows are then for picking one. */
  picking?: boolean;
  /** A job whose title takes focus once it's drawn: the one just closed, or a page's first. */
  focusOn?: string | undefined;
  /** Says the job's title has taken focus, or that it has no row to take it. */
  onFocused?: () => void;
  /** The job drawn as the best of them, on a card of its own, if any, and why it fits. */
  best?: string | undefined;
  why?: readonly FitPoint[] | undefined;
  /** Whether the rows keep a column for the fits: not once every job is worked out and none has one. */
  fitColumn?: boolean;
  /** Looks for a job's own page on the employers' boards, and keeps what's found. */
  find: (job: Job) => Promise<unknown>;
  /** Where each job's application stands in the queue, by the job's ID, if it's there. */
  queued: ReadonlyMap<string, QueueItem['state']>;
  /** Each job's application that has gone, by the job's ID: where it stands takes the ways' place. */
  sent: ReadonlyMap<string, Pick<Card, 'id' | 'stage'>>;
  /** Puts a job in the queue, and takes it out again. */
  queueing: Queueing;
}) {
  const list = useRef<HTMLOListElement>(null);
  // Read once, as the list first draws: the tokens don't change under it.
  const [{ row: height, more }] = useState(heights);
  const bestAt = best === undefined ? -1 : rows.findIndex(({ job }) => job.id === best);
  const taller = bestAt === -1 ? 0 : more;
  useGlide();
  // A title takes focus without moving the list: it's been put where it's to be first.
  useEffect(() => {
    if (focusOn === undefined) return;
    list.current
      ?.querySelector<HTMLElement>(`a[href="${CSS.escape(addressOf(focusOn))}"]`)
      ?.focus({ preventScroll: true });
    onFocused?.();
  }, [focusOn, addressOf, onFocused]);
  return (
    <ol
      ref={list}
      className={`${styles['list'] ?? ''} ${picking ? (styles['picking'] ?? '') : ''}`.trim()}
      aria-label="Jobs"
      style={{ height: rows.length * height + taller }}
    >
      {rows.map(({ job, isNew, score, asksFor, others }, index) => {
        const gone = sent.get(job.id);
        const inQueue = queued.get(job.id);
        const isBest = index === bestAt;
        const look = isBest ? 'best' : 'row';
        return (
          <li
            key={job.id}
            className={[
              styles['row'],
              ways['row'],
              isBest && styles['best'],
              job.id === current && styles['current'],
            ]
              .filter(Boolean)
              .join(' ')}
            style={{ top: index * height + (bestAt !== -1 && index > bestAt ? more : 0) }}
            data-glide
            data-fades-out
            aria-setsize={count}
            aria-posinset={before + index + 1}
          >
            {fitColumn && (
              <div className={styles['fit']}>
                {score !== undefined && (
                  <FitScore
                    score={score}
                    strong={score >= STRONG_FIT}
                    weak={score < WEAK_FIT}
                    size={look}
                  />
                )}
              </div>
            )}
            <CompanyMark of={logoOfJob(job)} />
            {/* The best job's words glide as its why comes and goes under them. */}
            <div className={styles['job']} data-glide={isBest || undefined}>
              <p className={styles['title']}>
                {isNew && <span className={styles['new']}>New</span>}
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
                {/* Who and where, each where it's known, a dot only between what's there. */}
                {(job.company !== '' || job.place !== '') && (
                  <span className={styles['where']}>
                    {job.company !== '' && <span className={styles['company']}>{job.company}</span>}
                    {job.place !== '' && (
                      <span className={others?.places ? styles['withPlace'] : undefined}>
                        {`${job.company === '' ? '' : DOT}${job.place}`}
                      </span>
                    )}
                  </span>
                )}
                {others !== undefined && (
                  <OtherPlaces
                    {...{ job, others }}
                    address={placesAddress(job)}
                    onOpen={onPlaces}
                  />
                )}
                <span className={styles['via']}>
                  {`${job.company === '' && job.place === '' ? '' : DOT}via `}
                  <FoundOn job={job} listed={[listedIn(job, foundOn)]} />
                </span>
              </p>
              <Moving said={job.said} theirs={theirs} asksFor={asksFor} />
              {/* Beside an open job, the pane says all that fits. */}
              {isBest && !picking && <Why fits={why} />}
            </div>
            {/* Beside an open job its ways are the pane's, a press on the row bringing it there.
                Its pay stays the same part either way, so it goes to its new end from its old. */}
            {picking && gone !== undefined ? (
              <Standing>
                <span>In your applications</span> <span>at {STAGE_NAMES[gone.stage]}</span>
              </Standing>
            ) : picking && inQueue !== undefined && queueOffered(job, inQueue) ? (
              <Standing>
                <span className={styles['standsQueued']}>
                  <QueuedMark /> In your queue
                </span>
              </Standing>
            ) : (
              <Figures job={job} readAt={readAt} />
            )}
            {!picking && (
              <div className={styles['ways']} data-glide data-fades-out>
                {gone === undefined ? (
                  <>
                    <QueueAction job={job} queued={inQueue} queueing={queueing} look={look} />
                    <ApplyAction job={job} find={find} look={look} />
                  </>
                ) : (
                  <SentAction sent={gone} title={job.title} />
                )}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
