import { useCallback, useEffect, useRef, useState } from 'react';
import { Failure } from '../../errors/Failure';
import { ERRORS, withCode } from '../../errors/errors';
import type { Job } from '../../jobs/job';
import { Select } from '../../ui/components/Select';
import { Loading, Skeleton } from '../../ui/components/Skeleton';
import { showToast, Toasts } from '../../ui/components/Toast';
import type { ProfileName } from '../profile/changes';
import { hrefOf } from '../router';
import type { DocumentServices } from './DocumentsPage';
import styles from './documents-page.module.css';
import { Back, JobGone, JobNamed } from './JobHeader';
import editor from './letter-editor.module.css';
import { NO_PROFILE, UNWRITABLE, type Unwritable } from './letter-words';
import { LetterView } from './LetterView';
import type { LetterHere } from './letters';

/*
 * A job's cover letter (`#/documents/<job id>/letter`): the job named as its detail names it, and
 * the letter (`LetterView`), with more than one profile each one's own.
 */

/** A job's letter, shown, with every profile's name and the one forms get. */
interface Shown {
  readonly job: Job;
  readonly here: LetterHere;
  readonly names: readonly ProfileName[];
  readonly inUse: string;
}

/** A job with no letter to show: no profile to write it from, or no posting to write it to. */
interface Unshown {
  readonly job: Job;
  readonly none: 'no profile' | Unwritable;
}

/** Undefined while it's read; "gone" where the job is; "unread" where something can't be read. */
type Page = Shown | Unshown | 'gone' | 'unread' | undefined;

type Reads = Pick<DocumentServices, 'read' | 'list' | 'job' | 'posting' | 'letters'>;

/** What the page for a job shows, for the profile named or else the one in use. */
async function openingFor(jobId: string, reads: Reads, profileId?: string) {
  const [job, names, inUse] = await Promise.all([reads.job(jobId), reads.list(), reads.read()]);
  if (job === undefined) return 'gone';
  if (inUse === null) return { job, none: 'no profile' } satisfies Unshown;
  const here = await reads.letters.open(jobId, profileId ?? inUse.id);
  if (here !== undefined) return { job, here, names, inUse: inUse.id } satisfies Shown;
  // A posting with words opens a letter, so where it's there, it's said as unread.
  const posting = await reads.posting(jobId);
  if (posting === undefined) return { job, none: 'posting unread' } satisfies Unshown;
  if (posting.parts.length === 0) return { job, none: 'title only' } satisfies Unshown;
  throw new Error('That job’s letter couldn’t be opened.');
}

export function JobLetter({ jobId, read, list, job, posting, letters }: Reads & { jobId: string }) {
  const [page, setPage] = useState<Page>();
  /** The profile last chosen in the select: one chosen before it and read after isn't shown. */
  const chosen = useRef<string>(undefined);
  /** Counted up to read the page again, as it's read when it opens. */
  const [round, setRound] = useState(0);
  const readAgain = useCallback(() => {
    setRound((count) => count + 1);
  }, []);
  // Read as it opens, and again each round.
  useEffect(() => {
    let reading = true;
    openingFor(jobId, { read, list, job, posting, letters }).then(
      (opened) => {
        if (reading) setPage(opened);
      },
      () => {
        if (reading) setPage('unread');
      },
    );
    return () => {
      reading = false;
    };
  }, [jobId, read, list, job, posting, letters, round]);

  if (page === 'gone') return <JobGone />;
  const toJob = <Back to={hrefOf('jobs', jobId)}>Back to the job</Back>;
  if (page === undefined) {
    return (
      <div className={styles['page']}>
        {toJob}
        <Loading label="Loading this job’s cover letter">
          <div className={editor['letter']}>
            <Skeleton type="body" width="short" />
            <Skeleton type="body" />
            <Skeleton type="body" width="long" />
          </div>
        </Loading>
      </div>
    );
  }
  if (page === 'unread') {
    return (
      <div className={styles['page']}>
        {toJob}
        <Failure error={ERRORS.letterUnshown} className={styles['problem']} step="documents" />
      </div>
    );
  }
  const named = <JobNamed of="Your cover letter for" job={page.job} />;
  if ('none' in page) {
    return (
      <div className={styles['page']}>
        {toJob}
        {named}
        <p className={styles['said']}>
          {page.none === 'no profile' ? NO_PROFILE : UNWRITABLE[page.none]}
        </p>
      </div>
    );
  }

  const { here, names, inUse } = page;
  const { letter } = here;
  const choose = async (profileId: string) => {
    chosen.current = profileId;
    const reads = { read, list, job, posting, letters };
    const opened = await openingFor(jobId, reads, profileId).catch(() => undefined);
    if (chosen.current !== profileId) return;
    if (typeof opened !== 'object' || !('here' in opened)) {
      chosen.current = letter.profileId;
      showToast({ text: withCode(ERRORS.letterUnopened) });
      return;
    }
    setPage(opened);
  };
  const using = names.find(({ id }) => id === inUse)?.name;

  return (
    <div className={styles['page']}>
      {toJob}
      {named}
      <LetterView
        key={letter.profileId}
        here={here}
        letters={letters}
        onGone={readAgain}
        select={
          names.length > 1 && (
            <div className={styles['choose']}>
              <Select
                label="Profile"
                options={names.map(({ id, name }) => ({ id, label: name }))}
                value={letter.profileId}
                help={
                  letter.profileId === inUse || using === undefined
                    ? 'Forms get this one.'
                    : `Forms get ${using}.`
                }
                onChange={(key) => {
                  if (typeof key === 'string' && key !== letter.profileId) void choose(key);
                }}
              />
            </div>
          )
        }
      />
      <Toasts />
    </div>
  );
}
