import { useCallback, useEffect, useRef, useState } from 'react';
import type { TemplateId } from '../../documents/template-ids';
import type { FacesByTypeface } from '../../documents/templates';
import { Failure } from '../../errors/Failure';
import { ERRORS, withCode } from '../../errors/errors';
import { asksOf } from '../../jobs/fit/asks';
import { fitter, type JobFit } from '../../jobs/fit/fit';
import type { Job } from '../../jobs/job';
import { logger } from '../../lib/logger';
import type { Profile } from '../../profiles/profile';
import { Select } from '../../ui/components/Select';
import { Loading, Skeleton } from '../../ui/components/Skeleton';
import { showToast, Toasts } from '../../ui/components/Toast';
import type { ProfileName } from '../profile/changes';
import { hrefOf } from '../router';
import type { DocumentServices } from './DocumentsPage';
import styles from './documents-page.module.css';
import { everyFaces } from './every-faces';
import { Back } from '../Back';
import { FitView } from '../feed/FitView';
import { JobGone, JobNamed } from './JobHeader';
import editor from './letter-editor.module.css';
import { NO_PROFILE, UNWRITABLE, type Unwritable } from './letter-words';
import { LetterSheet } from './LetterSheet';
import { LetterView } from './LetterView';
import type { LetterHere } from './letters';

/*
 * A job's cover letter (`#/documents/<job id>/letter`): the job named as its detail names it, the
 * letter (`LetterView`), with more than one profile each one's own, the letter as it prints
 * (`LetterSheet`), and how the letter's profile fits the job, as its page shows it.
 */

/** A job's letter, shown, with every profile's name and the one forms get. */
interface Shown {
  readonly job: Job;
  readonly here: LetterHere;
  readonly names: readonly ProfileName[];
  readonly inUse: string;
  /** Whose letter it is: their name and contact details head it as it prints. */
  readonly profile: Profile;
  /** None where they can't be read: the sheet says so, and the letter is still theirs to write. */
  readonly faces: FacesByTypeface | undefined;
  /** The template their resume is in, which the letter follows. */
  readonly template: TemplateId;
  /** How the profile fits the job, from its posting; none where it says too little, or is unread. */
  readonly fit: JobFit | undefined;
}

/** A job with no letter to show: no profile to write it from, or no posting to write it to. */
interface Unshown {
  readonly job: Job;
  readonly none: 'no profile' | Unwritable;
}

/** Undefined while it's read; "gone" where the job is; "unread" where something can't be read. */
type Page = Shown | Unshown | 'gone' | 'unread' | undefined;

type Reads = Pick<
  DocumentServices,
  'read' | 'list' | 'open' | 'faces' | 'chosenTemplate' | 'job' | 'posting' | 'letters'
>;

/**
 * How a profile fits a job, from its posting, as the job's page works it out, less what they said
 * they want next: none where the posting can't be read or says too little.
 */
async function fitFor(job: Job, profile: Profile, reads: Pick<Reads, 'posting'>) {
  const posting = await reads.posting(job.id).catch((error: unknown) => {
    logger.warn('Documents: a job’s posting couldn’t be read for its fit', error);
    return undefined;
  });
  const asks = posting === undefined ? undefined : asksOf(job, posting.parts);
  return asks === undefined ? undefined : fitter({ profile, now: new Date() })?.(asks);
}

/** What the page for a job shows, for the profile named or else the one in use. */
async function openingFor(jobId: string, reads: Reads, profileId?: string) {
  const [job, names, inUse, faces, template] = await Promise.all([
    reads.job(jobId),
    reads.list(),
    reads.read(),
    everyFaces(reads.faces).catch((error: unknown) => {
      logger.warn('Documents: the fonts a letter prints in couldn’t be read', error);
      return undefined;
    }),
    // A template that can't be read is Plain, the one each profile starts with.
    reads.chosenTemplate().catch((error: unknown): TemplateId => {
      logger.warn('Documents: the chosen template couldn’t be read', error);
      return 'plain';
    }),
  ]);
  if (job === undefined) return 'gone';
  if (inUse === null) return { job, none: 'no profile' } satisfies Unshown;
  const here = await reads.letters.open(jobId, profileId ?? inUse.id);
  if (here !== undefined) {
    const profile = profileId === undefined ? inUse : await reads.open(profileId);
    if (profile === null) throw new Error('That profile couldn’t be read.');
    const fit = await fitFor(job, profile, reads);
    return { job, here, names, inUse: inUse.id, profile, faces, template, fit } satisfies Shown;
  }
  // A posting with words opens a letter, so where it's there, it's said as unread.
  const posting = await reads.posting(jobId);
  if (posting === undefined) return { job, none: 'posting unread' } satisfies Unshown;
  if (posting.parts.length === 0) return { job, none: 'title only' } satisfies Unshown;
  throw new Error('That job’s letter couldn’t be opened.');
}

export function JobLetter({
  jobId,
  read,
  list,
  open,
  faces,
  chosenTemplate,
  job,
  posting,
  letters,
  save,
}: Reads & Pick<DocumentServices, 'save'> & { jobId: string }) {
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
    openingFor(jobId, { read, list, open, faces, chosenTemplate, job, posting, letters }).then(
      (opened) => {
        if (reading) setPage(opened);
      },
      (error: unknown) => {
        logger.error('Documents: a job’s cover letter couldn’t be opened', error);
        if (reading) setPage('unread');
      },
    );
    return () => {
      reading = false;
    };
  }, [jobId, read, list, open, faces, chosenTemplate, job, posting, letters, round]);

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

  const { here, names, inUse, profile, template } = page;
  const { letter } = here;
  const choose = async (profileId: string) => {
    chosen.current = profileId;
    const reads = { read, list, open, faces, chosenTemplate, job, posting, letters };
    const opened = await openingFor(jobId, reads, profileId).catch((error: unknown) => {
      logger.error('Documents: a cover letter couldn’t be opened for another profile', error);
      return undefined;
    });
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
        printed={(words) => (
          <div className={styles['beside']}>
            <LetterSheet
              profile={profile}
              employer={letter.job.company}
              words={words}
              template={template}
              faces={page.faces}
              save={save}
            />
            {page.fit !== undefined && (
              <section className={styles['resume']} aria-labelledby="this-jobs-fit">
                <h2 id="this-jobs-fit" className={styles['heading']}>
                  How you fit this job
                </h2>
                <FitView fit={page.fit} named={names.length > 1 ? profile.name : undefined} />
              </section>
            )}
          </div>
        )}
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
