import { useMemo, type ReactNode } from 'react';
import type { Job } from '../../jobs/job';
import { Highlighter } from '../../ui/components/Brand';
import { PageHead, type HeadProgress } from '../PageHead';
import { WeekWords } from '../WeekWords';
import { hrefOf } from '../router';
import type { FitInUse, FitScores } from './fit-scores';
import { noneWellWords } from './head-words';
import { useTally } from './use-tally';
import type { Week } from './use-week';
import { figure } from '../../lib/written-in';

/*
 * The Jobs page's head (DESIGN 7, "The Jobs head"): how many of the jobs read fit the profile in
 * use well, out of how many, from how many boards; or, with none that does or no profile to
 * measure, how many were found. Counted over every job read, not the search's, so it holds still
 * while they type. Under it, the week's applications as the Applications head says them, its bar
 * where there's a weekly goal ("A head says how far you've come"). It's always a band, as the page
 * has jobs whenever it's drawn, with the search under its words.
 */

const jobsCount = (count: number) => (count === 1 ? '1 job' : `${figure(count)} jobs`);

export function JobsHead({
  jobs,
  fit,
  scores,
  resumeVisit,
  week,
  children,
}: {
  /** Every job read. */
  jobs: readonly Job[];
  /** The fit against the profile in use; none where there's no profile to measure. */
  fit?: FitInUse | undefined;
  scores?: FitScores | undefined;
  /** Setup's resume step, where there's no profile to measure against. */
  resumeVisit: string;
  /** The week's sent applications and the goal, once both are read. */
  week?: Week | undefined;
  /** The page's search. */
  children?: ReactNode;
}) {
  const tally = useTally(scores, jobs);
  const boards = useMemo(
    () =>
      new Set(jobs.flatMap((job) => [job.source, ...job.alsoOn.map(({ source }) => source)])).size,
    [jobs],
  );
  const boardsCount = boards === 1 ? '1 board' : `${figure(boards)} boards`;
  const from = `from ${boardsCount}`;
  const yours = fit?.named === undefined ? 'your profile' : `your ${fit.named} profile`;
  const progress: HeadProgress | undefined = week && {
    words: <WeekWords sent={week.sent} goal={week.goal} />,
    bar: week.goal === null ? undefined : { done: week.sent, of: week.goal },
    days: week.days,
  };
  const found = (
    <>
      {jobsCount(jobs.length)} <Highlighter size="step">found.</Highlighter>
    </>
  );

  if (scores === undefined) {
    return (
      <PageHead
        title="Jobs"
        line={found}
        sentence={
          <>
            {`From ${boardsCount}. `}
            <a href={resumeVisit}>Add your resume</a> to see how each one fits you.
          </>
        }
        progress={progress}
        search={children}
        band
      />
    );
  }
  if (tally === undefined)
    return <PageHead title="Jobs" counting progress={progress} search={children} band />;
  const { scored, strong } = tally;
  if (strong === 0) {
    // What was found goes on the line, and why none is on the highlighter in the sentence.
    return (
      <PageHead
        title="Jobs"
        line={found}
        sentence={
          <>
            {`From ${boardsCount}. ${noneWellWords(jobs.length, scored, yours)}`}
            {scored > 0 && (
              <>
                {' Add employers in your field under Job feed in '}
                <a href={hrefOf('settings')}>Settings</a>.
              </>
            )}
          </>
        }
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
  const of =
    scored === jobs.length
      ? `Of ${jobsCount(jobs.length)} ${from}`
      : `Of the ${jobsCount(scored)} ${from} with a posting to read`;
  const sentence = `${of}, ${scored === 1 ? '' : 'each '}scored out of 100 for ${yours}.`;
  return (
    <PageHead
      title="Jobs"
      line={line}
      sentence={sentence}
      progress={progress}
      search={children}
      band
    />
  );
}
