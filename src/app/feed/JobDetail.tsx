import { useEffect, useId, useMemo, useState, type Ref } from 'react';
import { findPlantedInstructions } from '../../ai/planted-instructions';
import type { PostingPart } from '../../boards/description';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { asksOf } from '../../jobs/fit/asks';
import { STRONG_FIT } from '../../jobs/fit/fit';
import { marksIn } from '../../jobs/fit/marks';
import { whereToApply } from '../../jobs/employer-page';
import type { Job } from '../../jobs/job';
import type { QueueItem } from '../../queue/item';
import type { Card } from '../applications/board';
import { postingText } from '../../research/ai-hooks';
import { ButtonLink } from '../../ui/components/Button';
import { FitScore } from '../../ui/components/Progress';
import type { Letters } from '../documents/letters';
import type { Tailorings } from '../documents/tailorings';
import { HeadWays, useThingTitle } from '../PageHead';
import { ThingHead, ThingPage } from '../ThingHead';
import { WrittenForAnAI } from '../WrittenForAnAI';
import { ApplyAction } from './ApplyAction';
import { ForThisJob } from './ForThisJob';
import type { CloserReads } from './closer-reads';
import { CloserReadView } from './CloserReadView';
import type { FitInUse, PostingsOf } from './fit-scores';
import { FitView } from './FitView';
import { heldWords } from './fit-words';
import { FoundOn } from './FoundOn';
import styles from './feed.module.css';
import { payWords, postedWords, workplaceWords } from './job-words';
import { PostingView } from './PostingView';
import { QueueAction, queueOffered, type Queueing } from './QueueAction';
import { SentAction } from './SentAction';
import { DOT } from '../../lib/text';
import { jobsAddress } from './search-address';

/** How many of its company's other jobs a job's detail lists. */
const MORE_SHOWN = 3;

/*
 * A job opened from the Jobs list, in the list's place or beside it: its title, who and where and
 * how it's worked with a link to each listing of it, its pay and when it was posted, its fit and an
 * AI's closer read of it, the ways on the row has and what Apply does, and its posting as its board
 * gave it with any lines in it written for an AI over it.
 */

/** "Northwind Freight · Ystad, Sweden · Hybrid": each where it's known. */
const metaOf = ({ company, place, workplace }: Job) =>
  [company, place, workplace && workplaceWords(workplace)].filter(Boolean).join(DOT);

/** "SEK 42,000 to SEK 48,000 a month · Posted 3 days ago": each where it's known. */
const factsOf = ({ pay, postedAt }: Job, readAt: number) =>
  [pay && payWords(pay), postedAt !== undefined && postedWords(postedAt, readAt)]
    .filter(Boolean)
    .join(DOT);

/** A job's posting as read for its detail: its parts, none where it has none, or that it failed. */
type PostingRead = { id: string; parts: readonly PostingPart[] } | { id: string; failed: true };

export function JobDetail({
  job,
  fit,
  reads,
  tailorings,
  letters,
  resumeVisit,
  postings,
  readAt,
  back,
  beside = false,
  arrived,
  heading,
  find,
  queued,
  sent,
  learned,
  queueing,
  atCompany,
  addressOf,
}: {
  /** The job, or that it isn't in the list any more. */
  job: Job | 'gone';
  /** The fit against the profile in use; none where there's no profile to measure. */
  fit?: FitInUse | undefined;
  /** An AI's closer read of the job, where there's a fit to read it beside. */
  reads?: CloserReads | undefined;
  /** The way to its resume, tailored to it, under its ways. */
  tailorings?: Pick<Tailorings, 'wayIn'> | undefined;
  /** The way to its cover letter, beside the way to its resume. */
  letters?: Pick<Letters, 'wayIn'> | undefined;
  /** Setup's resume step, where there's no profile to measure against. */
  resumeVisit: string;
  /** Each job's posting as kept, by its id. */
  postings: PostingsOf;
  /** When the jobs were read, which "Posted" counts back from. */
  readAt: number;
  /** The list's address, as it was searched. */
  back: string;
  /** Beside the list, which shows as it is: "Close" in place of "Back to jobs". */
  beside?: boolean;
  /**
   * How it came to be beside the list, where a press just brought it: `opened` there, or chosen in
   * place of the `other` job it shows now.
   */
  arrived?: 'opened' | 'other' | undefined;
  /** Its title, which takes focus as it opens. */
  heading: Ref<HTMLHeadingElement>;
  find: (job: Job) => Promise<unknown>;
  queued: QueueItem['state'] | undefined;
  /** Its application, where it's gone: then where it stands takes the ways' place. */
  sent?: Pick<Card, 'id' | 'stage'> | undefined;
  /**
   * Whether they've applied to a job from fillfree before, so they know what Apply does: unknown
   * while the board's read, when what Apply does is left out, so it never shows only to go.
   */
  learned: boolean | undefined;
  /** Puts a job in the queue, and takes it out again. */
  queueing: Queueing;
  /** The feed's other jobs at its company, newest first: none beside the list, which has them. */
  atCompany: readonly Job[];
  /** A job's address on the page, the list's search kept. */
  addressOf: (id: string) => string;
}) {
  const named = useId();
  // Alone, its title is the page's to focus; beside the list, the list's head is.
  const ownTitle = useThingTitle(heading);
  const titled = beside ? heading : ownTitle;
  const id = job === 'gone' ? undefined : job.id;
  const [read, setRead] = useState<PostingRead>();
  useEffect(() => {
    if (id === undefined) return;
    let live = true;
    postings([id]).then(
      ([kept]) => {
        if (live) setRead({ id, parts: kept?.parts ?? [] });
      },
      () => {
        if (live) setRead({ id, failed: true });
      },
    );
    return () => {
      live = false;
    };
  }, [postings, id]);
  // Nothing while it's read: it's on the device, so a placeholder would only flash.
  const posting = read?.id === id ? read : undefined;
  const parts = posting === undefined || 'failed' in posting ? undefined : posting.parts;
  const hasPosting = parts !== undefined && parts.length > 0;
  // Its fit, from its posting, as its row's score is worked out.
  const jobFit = useMemo(() => {
    if (job === 'gone' || fit === undefined || parts === undefined || parts.length === 0) return;
    const asks = asksOf(job, parts);
    return asks && fit.of(asks);
  }, [job, fit, parts]);
  const score = jobFit?.score;
  // Where its posting says what its fit names.
  const marks = useMemo(
    () => (jobFit === undefined || parts === undefined ? undefined : marksIn(parts, jobFit)),
    [jobFit, parts],
  );
  // What holds it back most, on its head.
  const held = jobFit && heldWords(jobFit);
  // Who, where and how, where any is known, then the boards: no dot before them with none.
  const meta = job === 'gone' ? '' : metaOf(job);
  // Its resume and letter, where there's a posting with words and a profile to make them from,
  // under its ways (DESIGN 7, "Heads that step back once learned"); their line's place held while
  // its posting is read.
  const makers = fit !== undefined && (tailorings !== undefined || letters !== undefined);
  const toMake = makers && hasPosting;
  const holdMakes = makers && posting === undefined;
  const makes =
    job === 'gone' ? undefined : toMake ? (
      <ForThisJob
        jobId={job.id}
        tailorings={tailorings}
        letters={letters}
        className={beside ? styles['makes'] : undefined}
      />
    ) : holdMakes ? (
      <p className={beside ? styles['makes'] : undefined} aria-hidden="true" data-held />
    ) : undefined;
  // The lines in it written for an AI, said once over it (SPEC 2.4): found in code, as no AI need
  // have read it.
  const planted = useMemo(
    () =>
      parts === undefined
        ? []
        : findPlantedInstructions([{ source: 'job posting', text: postingText(parts) }]),
    [parts],
  );
  // Its ways on: beside the list, buttons; alone, on its head, the white pill and "or" a link.
  const look = beside ? 'detail' : 'head';
  const apply = job !== 'gone' && <ApplyAction job={job} find={find} look={look} />;
  const queue = job !== 'gone' && queueOffered(job, queued) && (
    <QueueAction job={job} queued={queued} queueing={queueing} look={look} />
  );
  const ways =
    job === 'gone' ? undefined : sent !== undefined ? (
      <SentAction sent={sent} title={job.title} look={look} />
    ) : beside ? (
      <>
        {apply}
        {queue}
      </>
    ) : (
      // "In your queue", once it's in, says where it stands, so no "or" before it.
      <HeadWays
        main={apply}
        others={queue === false ? undefined : queue}
        or={queued === undefined}
      />
    );
  // What Apply does, where it opens a form, until they've applied from fillfree once: the others
  // say what they do. Nothing about sending, as the panel's "Apply with my AI" may send it in
  // "Submit for me", and its own caption says what it does in their mode.
  const hint =
    job !== 'gone' && learned === false && sent === undefined && whereToApply(job) !== undefined
      ? 'Apply opens its form in a new tab. Press fillfree’s icon there to fill it in.'
      : undefined;
  const fitPart =
    job === 'gone' ? null : fit === undefined ? (
      <div className={styles['fitState']}>
        <p className={styles['fitWords']}>Add your resume to see how each job fits you.</p>
        <ButtonLink variant="link" href={resumeVisit}>
          Add your resume
        </ButtonLink>
      </div>
    ) : parts === undefined ? null : parts.length === 0 ? (
      <p className={styles['fitWords']}>
        Its board gave only the title, so there’s no fit to work out.
      </p>
    ) : jobFit === undefined ? (
      <p className={styles['fitWords']}>Its posting says too little to work out a fit.</p>
    ) : (
      <>
        <FitView fit={jobFit} named={fit.named} marked />
        {reads !== undefined && <CloserReadView jobId={job.id} reads={reads} named={fit.named} />}
      </>
    );
  const rest =
    job === 'gone' ? null : (
      <>
        {posting !== undefined &&
          ('failed' in posting ? (
            <Failure
              error={ERRORS.postingUnread}
              className={styles['problem']}
              step="jobs"
              role="status"
            />
          ) : (
            posting.parts.length > 0 && (
              <div className={styles['detailPosting']}>
                <WrittenForAnAI planted={planted} read={false} />
                <PostingView parts={posting.parts} marks={marks} />
              </div>
            )
          ))}
        {atCompany.length > 0 && (
          <section className={styles['more']} aria-labelledby={`${named}-more`}>
            <h3 id={`${named}-more`} className={styles['moreHeading']}>
              More at {job.company}
            </h3>
            <ul className={styles['others']}>
              {atCompany.slice(0, MORE_SHOWN).map((other) => (
                <li key={other.id} className={styles['other']}>
                  <a href={addressOf(other.id)} className={styles['otherTitle']}>
                    {other.title}
                  </a>
                  {other.place !== '' && (
                    <span className={styles['otherWhere']}>{other.place}</span>
                  )}
                </li>
              ))}
            </ul>
            {/* The rest by the list's own search, so no count: it finds the name's words in
                titles and other companies' names too. */}
            {atCompany.length > MORE_SHOWN && (
              <a className={styles['listing']} href={jobsAddress({ role: job.company })}>
                <span data-words>Search for {job.company}</span>
              </a>
            )}
          </section>
        )}
      </>
    );
  // Alone, in the list's place: its head on the brand ground, with its fit at the right and what
  // holds it back under its facts, and its ways under them with what to make for it; then on the
  // calm body what fits, its posting and more at its company, the fit beside the rest where the
  // window has room (DESIGN 7, "The posting beside its fit").
  if (!beside) {
    return (
      <ThingPage
        page="Jobs"
        named={named}
        head={
          <ThingHead
            back={{ href: back, words: 'Back to jobs' }}
            title={job === 'gone' ? 'That job isn’t here' : job.title}
            titleId={named}
            titleRef={titled}
            facts={
              job === 'gone' ? (
                <p>It may have gone from your feed.</p>
              ) : (
                <>
                  <p>
                    {meta === '' ? 'via ' : `${meta}${DOT}via `}
                    <FoundOn job={job} />
                  </p>
                  {factsOf(job, readAt) !== '' && <p>{factsOf(job, readAt)}</p>}
                </>
              )
            }
            standing={
              held && (
                <>
                  {held.lead !== undefined && <span data-lead>{held.lead} </span>}
                  {held.why}
                </>
              )
            }
            figure={
              score === undefined ? undefined : (
                <FitScore score={score} strong={score >= STRONG_FIT} size="head" />
              )
            }
            ways={ways}
            note={hint}
            makes={makes}
          />
        }
      >
        {job !== 'gone' && (
          <div className={styles['detail']} data-alone={hasPosting || undefined}>
            <div className={styles['detailFit']}>
              <div className={styles['detailMain']}>{fitPart}</div>
            </div>
            <div className={styles['detailReading']}>{rest}</div>
          </div>
        )}
      </ThingPage>
    );
  }
  return (
    <article
      className={`${styles['detail'] ?? ''} ${styles['detailBeside'] ?? ''}`}
      data-arrived={arrived}
      aria-labelledby={named}
    >
      <a className={styles['back']} href={back}>
        <svg className={styles['chevron']} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7 7l10 10M17 7L7 17" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span data-words>Close</span>
      </a>
      {job === 'gone' ? (
        <div className={styles['named']}>
          <h2 id={named} ref={titled} tabIndex={-1} className={styles['detailTitle']}>
            That job isn’t here
          </h2>
          <p className={styles['detailFacts']}>It may have gone from your feed.</p>
        </div>
      ) : (
        <div className={styles['detailParts']}>
          <div className={styles['detailMain']}>
            <header className={styles['detailHeading']}>
              <div className={styles['named']}>
                <h2 id={named} ref={titled} tabIndex={-1} className={styles['detailTitle']}>
                  {job.title}
                </h2>
                <p className={styles['detailMeta']}>
                  {meta === '' ? 'via ' : `${meta}${DOT}via `}
                  <FoundOn job={job} />
                </p>
                {factsOf(job, readAt) !== '' && (
                  <p className={styles['detailFacts']}>{factsOf(job, readAt)}</p>
                )}
              </div>
              {score !== undefined && <FitScore score={score} strong={score >= STRONG_FIT} />}
            </header>
            <div className={styles['applying']}>
              <div className={styles['detailActions']}>{ways}</div>
              {hint !== undefined && <p className={styles['applyHint']}>{hint}</p>}
              {makes}
            </div>
            {fitPart}
          </div>
          {rest}
        </div>
      )}
    </article>
  );
}
