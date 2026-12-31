import { Fragment, type ReactNode } from 'react';
import type { AllOf } from '../../job-board/job-list';
import { Highlighter } from '../../ui/components/Brand';
import { PageHead, type HeadProgress } from '../PageHead';
import { WeekWords } from '../WeekWords';
import { CHANGE_FEED, hrefOf } from '../router';
import type { FitInUse, Tally } from './fit-scores';
import { noneWellWords } from './head-words';
import { jobsCount } from './jobs-count';
import type { SinceWords } from './since-words';
import { type JobsComing, useComingHead } from './use-coming-head';
import type { Week } from './use-week';
import { figure } from '../../lib/written-in';
import styles from './jobs-head.module.css';

/*
 * The Jobs page's head (DESIGN 7, "The Jobs head"): how many of the jobs read fit the profile in
 * use well, out of how many, from how many boards; or, with none that does or no profile to
 * measure, how many were found. Counted over every job read, not the search's, so it holds still
 * while they type. Under it, the week's applications as the Applications head says them, its bar
 * where there's a weekly goal ("A head says how far you've come"), and after a day away, what came
 * by itself since ("What changed since the last visit, on Jobs"). It's always a band, as the page
 * has jobs whenever it's drawn, with the search under its words.
 */

/** What came since the last visit: "Since yesterday:" muted, then each part, its page linked. */
function Since({ since }: { since: SinceWords }) {
  return (
    <>
      <span data-lead>{since.when}</span>{' '}
      {since.parts.map(({ words, to }, index) => (
        <Fragment key={words}>
          {index > 0 && ', '}
          <a href={hrefOf(to)}>{words}</a>
        </Fragment>
      ))}
      .
    </>
  );
}

export function JobsHead({
  all,
  fit,
  tally,
  coming,
  isCounting = false,
  isByFit = false,
  resumeVisit,
  week,
  since,
  countries,
  children,
}: {
  /** What there is among every job read. */
  all: Pick<AllOf, 'count' | 'boards' | 'hasKept'>;
  /** The fit against the profile in use; none where there's no profile to measure. */
  fit?: FitInUse | undefined;
  /** How many of them have a fit and fit well, once it can be said. */
  tally?: Tally | undefined;
  /** The jobs as they come, where they're still to: their count is said until they're here. */
  coming?: JobsComing | undefined;
  /** Whether something of what's chosen is still to come, so how many there are isn't known. */
  isCounting?: boolean;
  /** Whether they're listed by how well they fit, the best first. */
  isByFit?: boolean;
  /** Setup's resume step, where there's no profile to measure against. */
  resumeVisit: string;
  /** The week's sent applications and the goal, once both are read. */
  week?: Week | undefined;
  /** What came by itself since the last visit on an earlier day; none where nothing did. */
  since?: SinceWords | undefined;
  /** The countries they see the job board's jobs in, with the way to change them; none without. */
  countries?: ReactNode;
  /** The page's search. */
  children?: ReactNode;
}) {
  const soFar = useComingHead(coming, isByFit);
  // Where they're from: the countries chosen, and the feed where it has some the board doesn't; with
  // none chosen, how many boards. By its key it's one thing in every sentence, so the countries'
  // button keeps the focus as what's said around it changes.
  const { count, boards, hasKept: feedToo } = all;
  // Its stop or comma is given with it, as the countries' button can't be parted from it.
  const fromWords = (start: 'From' | 'from', stop: '.' | ',' | '') =>
    countries === undefined ? (
      `${start} ${boards === 1 ? '1 board' : `${figure(boards)} boards`}${stop}`
    ) : (
      <Fragment key="from">
        {start === 'From' ? 'In ' : 'in '}
        <span className={styles['stopped']}>
          {countries}
          {feedToo ? ',' : stop}
        </span>
        {feedToo && ` and from your feed${stop}`}
      </Fragment>
    );
  const yours = fit?.named === undefined ? 'your profile' : `your ${fit.named} profile`;
  const progress: HeadProgress | undefined = week && {
    words: <WeekWords {...week} />,
    total: week.total,
    bar: week.goal === null ? undefined : { done: week.sent, of: week.goal },
    days: week.days,
  };
  const standing = since && <Since since={since} />;
  const found = (
    <>
      {jobsCount(count)} <Highlighter size="step">found.</Highlighter>
    </>
  );

  if (soFar !== undefined || isCounting) {
    const chosen = countries && <>{fromWords('From', '.')}</>;
    const words = soFar ?? { counting: true, sentence: chosen };
    return <PageHead title="Jobs" {...words} progress={progress} search={children} band />;
  }
  if (count === 0) {
    // Those there are are all in countries they don't look in, or theirs are still on their way.
    return (
      <PageHead
        title="Jobs"
        line={
          <>
            no jobs <Highlighter size="step">yet.</Highlighter>
          </>
        }
        sentence={countries && <>There are none {fromWords('from', '')} right now.</>}
        standing={standing}
        progress={progress}
        search={children}
        band
      />
    );
  }
  if (fit === undefined) {
    return (
      <PageHead
        title="Jobs"
        line={found}
        sentence={
          <>
            {fromWords('From', '.')} <a href={resumeVisit}>Add your resume</a> to see how each one
            fits you.
          </>
        }
        standing={standing}
        progress={progress}
        search={children}
        band
      />
    );
  }
  if (tally === undefined) {
    return <PageHead title="Jobs" counting progress={progress} search={children} band />;
  }
  const { scored, strong } = tally;
  if (strong === 0) {
    // What was found goes on the line, and why none is on the highlighter in the sentence.
    return (
      <PageHead
        title="Jobs"
        line={found}
        sentence={
          <>
            {fromWords('From', '.')} {noneWellWords(count, scored, yours)}
            {scored > 0 && (
              <>
                {' Add employers in your field under Job feed in '}
                <a href={CHANGE_FEED}>Settings</a>.
              </>
            )}
          </>
        }
        standing={standing}
        progress={progress}
        search={children}
        band
      />
    );
  }
  const line = (
    <>
      {figure(strong)} {strong === 1 ? 'fits' : 'fit'} you{' '}
      <Highlighter size="step">well.</Highlighter>
    </>
  );
  const every = scored === count;
  // Beside the jobs, where what follows them is long.
  const readable = every ? '' : ' with a posting to read';
  const long = countries !== undefined && feedToo;
  const after = long ? '' : readable;
  const sentence = (
    <>
      {every ? `Of ${jobsCount(count)}` : `Of the ${jobsCount(scored)}`}
      {long && readable !== '' ? `${readable}, ` : ' '}
      {fromWords('from', after === '' ? ',' : '')}
      {after !== '' && `${after},`}
      {` ${scored === 1 ? '' : 'each '}scored out of 100 for ${yours}.`}
    </>
  );
  return (
    <PageHead
      title="Jobs"
      line={line}
      sentence={sentence}
      standing={standing}
      progress={progress}
      search={children}
      band
    />
  );
}
