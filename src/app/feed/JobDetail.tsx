import { useId, useMemo, type Ref } from 'react';
import { findPlantedInstructions } from '../../ai/planted-instructions';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { asksOf } from '../../jobs/fit/asks';
import { type JobFit, STRONG_FIT } from '../../jobs/fit/fit';
import { marksIn } from '../../jobs/fit/marks';
import { onlyGoesOn } from '../../boards/new-grad';
import { STARTUP_JOBS } from '../../job-board/startup-jobs';
import { onItsOwnSite, opensItsForm, whereToApply } from '../../jobs/employer-page';
import type { Others } from '../../job-board/job-list';
import type { ListedJob } from '../../job-board/listed';
import type { Job } from '../../jobs/job';
import type { QueueItem } from '../../queue/item';
import type { Card } from '../applications/board';
import { postingText } from '../../research/ai-hooks';
import { Button, ButtonLink } from '../../ui/components/Button';
import { Loading, Skeleton } from '../../ui/components/Skeleton';
import { FitScore } from '../../ui/components/Progress';
import type { Letters } from '../documents/letters';
import type { Tailorings } from '../documents/tailorings';
import { HeadWays, useThingTitle } from '../PageHead';
import { ADD_STARTUP_JOBS_KEY } from '../router';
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
import { OnRegister } from './OnRegister';
import { movingWords, payWords, postedWords, workplaceWords } from './job-words';
import { OtherPlaces } from './OtherPlaces';
import { PostingView } from './PostingView';
import { QueueAction, queueOffered, type Queueing } from './QueueAction';
import { SentAction } from './SentAction';
import { ReadItThere, ShowItHere } from './ShowItHere';
import { DOT } from '../../lib/text';
import { jobsAddress } from './search-address';
import { usePosting, type AskedPosting } from './use-posting';

/*
 * A job opened from the Jobs list, in the list's place or beside it: its title, who and where, in
 * how many more places, and how it's worked with a link to each listing of it, its pay and when it
 * was posted, its fit and an AI's closer read of it, the ways on the row has and what Apply does,
 * and its posting as its board gave it with any lines in it written for an AI over it.
 */

/** What the page says of a job's others: the same job elsewhere, and more at its company. */
export interface OthersOfJob {
  /** What else it is, where it's in more places than one. */
  places?: Others | undefined;
  /** The newest few other jobs at its company, and how many there are: none beside the list. */
  jobs: readonly Job[];
  count: number;
}

/** "SEK 42,000 to SEK 48,000 a month · Posted 3 days ago · Sponsors a visa": each where known. */
const factsOf = ({ pay, postedAt, said }: ListedJob, readAt: number) =>
  [pay && payWords(pay), postedAt !== undefined && postedWords(postedAt, readAt), movingWords(said)]
    .filter(Boolean)
    .join(DOT);

/** Where the rest of a job is that its list gives only the title of. */
const restIsOn = ({ company }: Job) =>
  company === '' ? 'its employer’s page' : `its page at ${company}`;

/** What a job on Startup Jobs is without for want of a key, and the way to add one. */
function NeedsKey({ words }: { words: string }) {
  return (
    <div className={styles['fitState']}>
      <p className={styles['fitWords']}>{words}</p>
      <ButtonLink variant="link" href={ADD_STARTUP_JOBS_KEY}>
        Add a Startup Jobs key
      </ButtonLink>
    </div>
  );
}

export function JobDetail({
  job,
  fitOnBoard,
  fit,
  reads,
  tailorings,
  letters,
  resumeVisit,
  postings,
  askPosting,
  allowEverySite,
  theirs,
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
  others: { places, ...atCompany },
  placesAddress,
  onPlaces,
  addressOf,
}: {
  /** The job, or that it isn't in the list any more. */
  job: ListedJob | 'gone';
  /** Its fit as the job board has it, where it's there, until its posting is read. */
  fitOnBoard?: JobFit | undefined;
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
  /**
   * Asks its employer's board for its posting, for a job on the job board: none where the page has no
   * job board.
   */
  askPosting?: ((job: Job) => Promise<AskedPosting | undefined>) | undefined;
  /**
   * Asks the browser for every site, for postings on employers' own: whether they allowed it. None
   * where the page has no job board.
   */
  allowEverySite?: (() => Promise<boolean>) | undefined;
  /** The countries and regions they can work in, by their codes: none where that isn't known. */
  theirs: readonly string[];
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
  others: OthersOfJob;
  /** The address of the list of a job's places, and what follows a press on the link to it. */
  placesAddress: (job: ListedJob) => string;
  onPlaces?: (() => void) | undefined;
  /** A job's address on the page, the list's search kept. */
  addressOf: (id: string) => string;
}) {
  const named = useId();
  // Alone, its title is the page's to focus; beside the list, the list's head is.
  const ownTitle = useThingTitle(heading);
  const titled = beside ? heading : ownTitle;
  // Nothing while what's kept is read: it's on the device, so a placeholder would only flash.
  const { posting, again } = usePosting(job === 'gone' ? undefined : job, postings, askPosting);
  const parts = posting !== undefined && 'parts' in posting ? posting.parts : undefined;
  const hasPosting = parts !== undefined && parts.length > 0;
  // Its place is held while it's coming, so what's around it doesn't move as it does.
  const coming = posting !== undefined && 'asking' in posting;
  // Its fit, from its posting, as its row's score is worked out; and before that's here, as the job
  // board has it.
  const jobFit = useMemo(() => {
    if (job === 'gone' || fit === undefined) return;
    if (parts === undefined || parts.length === 0) return fitOnBoard;
    const asks = asksOf(job, parts);
    return asks && fit.of(asks);
  }, [job, fit, parts, fitOnBoard]);
  const score = jobFit?.score;
  // Where its posting says what its fit names.
  const marks = useMemo(
    () => (jobFit === undefined || parts === undefined ? undefined : marksIn(parts, jobFit)),
    [jobFit, parts],
  );
  // What holds it back most, on its head.
  const held = jobFit && heldWords(jobFit);
  // Who, where and how, where any is known, then the boards: no dot before them with none.
  const whose = job === 'gone' ? '' : [job.company, job.place].filter(Boolean).join(DOT);
  const worked = job !== 'gone' && job.workplace !== undefined && workplaceWords(job.workplace);
  const meta = job !== 'gone' && (
    <>
      {whose}
      {places !== undefined && (
        <OtherPlaces job={job} others={places} address={placesAddress(job)} onOpen={onPlaces} />
      )}
      {worked !== false && `${whose === '' ? '' : DOT}${worked}`}
      {whose === '' && worked === false ? 'via ' : `${DOT}via `}
      <FoundOn job={job} />
    </>
  );
  // Its resume and letter, where there's a posting with words and a profile to make them from,
  // under its ways (DESIGN 7, "Heads that step back once learned"); their line's place held while
  // its posting is read.
  const makers = fit !== undefined && (tailorings !== undefined || letters !== undefined);
  const toMake = makers && hasPosting;
  const holdMakes = makers && (posting === undefined || coming);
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
  const applyAt = job === 'gone' ? undefined : whereToApply(job);
  const hint =
    learned === false && sent === undefined && job !== 'gone' && opensItsForm(job)
      ? 'Apply opens its form in a new tab. Press fillfree’s icon there to fill it in.'
      : undefined;
  // On the New Grad list alone, which has no postings, with or without a resume to measure.
  const noneThere = applyAt !== undefined && onlyGoesOn(applyAt) && parts?.length === 0;
  // Its page on its employer's own site, to read its posting at where fillfree can't show it. What
  // it asks is in the board's file all the same.
  const ownPage = job === 'gone' ? undefined : onItsOwnSite(job);
  const readItAt = parts?.length === 0 ? ownPage : undefined;
  // Only where a yes would have it asked for: not where it was read and says nothing, or never is.
  const isOffered =
    allowEverySite !== undefined &&
    posting !== undefined &&
    'parts' in posting &&
    posting.needsEverySite === true;
  // Startup Jobs gives a posting only with a key of theirs, and its fit is worked out from that:
  // one from before it was removed can still be here.
  const needsKey = job !== 'gone' && job.source === STARTUP_JOBS && parts?.length === 0;
  const fitPart =
    job === 'gone' ? null : needsKey && jobFit === undefined ? (
      <NeedsKey words="Without a key, Startup Jobs gives only the title. A key is free, and brings its posting and how well it fits you." />
    ) : noneThere ? (
      <p className={styles['fitWords']}>
        {`The list it’s on gives only the title, so there’s no fit to work out. The rest is on ${restIsOn(job)}.`}
      </p>
    ) : fit === undefined ? (
      <div className={styles['fitState']}>
        <p className={styles['fitWords']}>Add your resume to see how each job fits you.</p>
        <ButtonLink variant="link" href={resumeVisit}>
          Add your resume
        </ButtonLink>
      </div>
    ) : jobFit !== undefined ? (
      <>
        <FitView fit={jobFit} named={fit.named} marked={hasPosting || coming} />
        {reads !== undefined && hasPosting && (
          <CloserReadView jobId={job.id} reads={reads} named={fit.named} />
        )}
      </>
    ) : parts === undefined ? null : hasPosting || readItAt !== undefined ? (
      <p className={styles['fitWords']}>Its posting says too little to work out a fit.</p>
    ) : (
      <p className={styles['fitWords']}>
        Its board gave only the title, so there’s no fit to work out.
      </p>
    );
  const rest =
    job === 'gone' ? null : (
      <>
        {coming && (
          <div className={styles['detailPosting']}>
            <Loading label="Getting its posting">
              <div className={styles['postingComing']}>
                <Skeleton type="label" width="short" />
                <Skeleton width="long" />
                <Skeleton />
                <Skeleton width="medium" />
              </div>
            </Loading>
          </div>
        )}
        {posting !== undefined && 'failed' in posting && (
          <div className={styles['postingFailed']}>
            <Failure
              error={posting.failed === 'here' ? ERRORS.postingUnread : ERRORS.postingUnreached}
              className={styles['problem']}
              step="jobs"
              role="status"
            />
            {posting.failed === 'there' && (
              <div className={styles['waysOn']}>
                <Button variant="secondary" onPress={again}>
                  Try again
                </Button>
                {ownPage !== undefined && <ReadItThere at={ownPage} />}
              </div>
            )}
          </div>
        )}
        {needsKey && jobFit !== undefined && (
          <NeedsKey words="Startup Jobs gives its posting only with a key, which is free." />
        )}
        {readItAt !== undefined && !isOffered && (
          <div className={styles['fitState']}>
            <p className={styles['fitWords']}>The whole posting is on {restIsOn(job)}.</p>
            <ReadItThere at={readItAt} />
          </div>
        )}
        {readItAt !== undefined && isOffered && (
          <ShowItHere
            on={restIsOn(job)}
            at={readItAt}
            allow={allowEverySite}
            onAllowed={() => {
              // The offer goes as its posting comes, so the job's title takes the keyboard, as it
              // did when the job was opened.
              document.getElementById(named)?.focus({ preventScroll: true });
              again();
            }}
          />
        )}
        {hasPosting && (
          <div className={styles['detailPosting']}>
            <WrittenForAnAI planted={planted} read={false} />
            <PostingView parts={parts} marks={marks} />
          </div>
        )}
        {atCompany.count > 0 && (
          <section className={styles['more']} aria-labelledby={`${named}-more`}>
            <h3 id={`${named}-more`} className={styles['moreHeading']}>
              More at {job.company}
            </h3>
            <ul className={styles['others']}>
              {atCompany.jobs.map((other) => (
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
            {/* The rest by the list's own search, at the company alone. */}
            {atCompany.count > atCompany.jobs.length && (
              <a className={styles['listing']} href={jobsAddress({ role: `at ${job.company}` })}>
                <span data-words>See all their jobs</span>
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
                  <p>{meta}</p>
                  {factsOf(job, readAt) !== '' && <p>{factsOf(job, readAt)}</p>}
                  <OnRegister said={job.said} theirs={theirs} />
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
          <div className={styles['detail']} data-alone={hasPosting || coming || undefined}>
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
                <p className={styles['detailMeta']}>{meta}</p>
                {factsOf(job, readAt) !== '' && (
                  <p className={styles['detailFacts']}>{factsOf(job, readAt)}</p>
                )}
                <OnRegister said={job.said} theirs={theirs} className={styles['detailFacts']} />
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
