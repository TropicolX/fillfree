import { useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import type { TemplateId } from '../../documents/template-ids';
import { TEMPLATES, type FacesByTypeface } from '../../documents/templates';
import { Failure } from '../../errors/Failure';
import { ERRORS, withCode } from '../../errors/errors';
import { asksOf } from '../../jobs/fit/asks';
import { fitter, type JobFit } from '../../jobs/fit/fit';
import type { Job } from '../../jobs/job';
import { logger } from '../../lib/logger';
import type { Profile } from '../../profiles/profile';
import { Select } from '../../ui/components/Select';
import { Skeleton } from '../../ui/components/Skeleton';
import { showToast, Toasts } from '../../ui/components/Toast';
import type { ProfileName } from '../profile/changes';
import { hrefOf } from '../router';
import type { DocumentServices } from './DocumentsPage';
import styles from './documents-page.module.css';
import { everyFaces } from './every-faces';
import { Back } from '../Back';
import { FitView } from '../feed/FitView';
import { DownloadWays } from './DocumentsHead';
import { JobGone, jobFacts } from './JobHeader';
import editor from './letter-editor.module.css';
import type { Words } from './LetterEditor';
import {
  letterSetOf,
  NO_PROFILE,
  UNWRITABLE,
  wordCountOf,
  wordsAfter,
  type Unwritable,
} from './letter-words';
import { letterFile, LetterSheet, type SetLetter, useLetterSet } from './LetterSheet';
import { LetterView } from './LetterView';
import type { KeptLetter } from '../../letters/kept-letters';
import type { LetterHere, Letters } from './letters';
import { PageBody, useThingTitle } from '../PageHead';
import { ThingHead, ThingPage, WayHeld } from '../ThingHead';
import { figure } from '../../lib/written-in';
import { type Downloadable, useDownloads } from './use-downloads';

/*
 * A job's cover letter (`#/documents/<job id>/letter`): its head on the brand ground, the job's
 * title with the letter's words at its right and its downloads under it (DESIGN 7, "A thing's
 * head"), then the letter (`LetterView`), with more than one profile each one's own, the letter as
 * it prints (`LetterSheet`), and how the letter's profile fits the job, as its page shows it.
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
  if (page === 'unread') {
    // Where it couldn't be read, the plain card a list keeps when its page can't be read: the way
    // back, and why, with no head to say anything in.
    return (
      <PageBody one="Documents">
        <div className={styles['page']}>
          <Back to={hrefOf('jobs', jobId)}>Back to the job</Back>
          <Failure error={ERRORS.letterUnshown} className={styles['problem']} step="documents" />
        </div>
      </PageBody>
    );
  }

  const choose = async (was: Shown, profileId: string) => {
    chosen.current = profileId;
    const reads = { read, list, open, faces, chosenTemplate, job, posting, letters };
    const opened = await openingFor(jobId, reads, profileId).catch((error: unknown) => {
      logger.error('Documents: a cover letter couldn’t be opened for another profile', error);
      return undefined;
    });
    if (chosen.current !== profileId) return;
    if (typeof opened !== 'object' || !('here' in opened)) {
      chosen.current = was.here.letter.profileId;
      showToast({ text: withCode(ERRORS.letterUnopened) });
      return;
    }
    setPage(opened);
  };
  return (
    <LetterPage
      jobId={jobId}
      page={page}
      letters={letters}
      save={save}
      onGone={readAgain}
      onChoose={(was, profileId) => void choose(was, profileId)}
    />
  );
}

/** The words of a letter as it's kept, as the editor starts with them. */
const wordsOf = (letter: KeptLetter): Words => ({
  frame: letter.frame,
  words: letter.paragraphs.map((paragraph) => paragraph.words),
});

/**
 * The letter's page while it's read, with nothing to show, and shown: one head, and one title in
 * it, in each, so focus given the title as the page opens stays (DESIGN 7, "A thing's head"). Its
 * words as they're on the page are its head's figure, set in its template under them, with its
 * PDF and Word file as its ways once it has any.
 */
function LetterPage({
  jobId,
  page,
  letters,
  save,
  onGone,
  onChoose,
}: {
  jobId: string;
  page: Shown | Unshown | undefined;
  letters: Letters;
  save: DocumentServices['save'];
  /** Where the job, its posting's words or the profile went while it was open. */
  onGone: () => void;
  /** Shows the letter of another profile in this one's place. */
  onChoose: (was: Shown, profileId: string) => void;
}) {
  const named = useId();
  const titled = useThingTitle();
  const shown = page !== undefined && 'here' in page ? page : undefined;
  const letter = shown?.here.letter;
  const kept = useMemo(() => (letter === undefined ? undefined : wordsOf(letter)), [letter]);
  // The words on the page as the editor last said them, of the profile's letter it's showing.
  const [said, setSaid] = useState<{ profileId: string; words: Words }>();
  const profileId = letter?.profileId;
  const onWords = useCallback(
    (words: Words) => {
      if (profileId !== undefined) setSaid({ profileId, words });
    },
    [profileId],
  );
  // Set again once typing lets it, as setting it takes longer than a key.
  const printing = useDeferredValue(said?.profileId === profileId ? said?.words : kept);
  const set = useLetterSet(shown?.profile, printing, shown?.template, shown?.faces);
  const count = printing === undefined ? 0 : wordCountOf(printing.words);

  const back = { href: hrefOf('jobs', jobId), words: 'Back to the job' };
  const eyebrow = 'Your cover letter for';
  const head =
    page === undefined
      ? {
          // The head's shape, line for line, so nothing under it moves once it's read.
          title: (
            <>
              <VisuallyHidden>Loading this job’s cover letter</VisuallyHidden>
              <Skeleton type="head" width="medium" />
            </>
          ),
          facts: <Skeleton type="lead" width="medium" />,
          ways: <WayHeld />,
        }
      : {
          title: page.job.title,
          facts: <p>{jobFacts(page.job)}</p>,
          ...(shown !== undefined && {
            figure: (
              <LetterFigure
                count={count}
                set={
                  set === undefined
                    ? undefined
                    : letterSetOf(TEMPLATES[shown.template].name, set.pages, count)
                }
              />
            ),
            ...(count > 0 &&
              set !== undefined && {
                ways: (
                  <LetterDownloads
                    file={letterFile(set, shown.profile, shown.here.letter.job.company, save)}
                  />
                ),
              }),
          }),
        };
  return (
    <ThingPage
      page="Documents"
      named={named}
      head={<ThingHead back={back} eyebrow={eyebrow} titleId={named} titleRef={titled} {...head} />}
    >
      {page === undefined ? (
        <div className={editor['letter']} aria-hidden="true">
          <Skeleton type="body" width="short" />
          <Skeleton type="body" />
          <Skeleton type="body" width="long" />
        </div>
      ) : shown === undefined ? (
        <p className={styles['said']}>
          {'none' in page && (page.none === 'no profile' ? NO_PROFILE : UNWRITABLE[page.none])}
        </p>
      ) : (
        <LetterShown
          shown={shown}
          letters={letters}
          set={set}
          count={count}
          onWords={onWords}
          onGone={onGone}
          onChoose={(profileId) => {
            onChoose(shown, profileId);
          }}
        />
      )}
      <Toasts />
    </ThingPage>
  );
}

/**
 * Its words as its head's figure: how many, in the head's display type, "words" after them in the
 * lead's, and how it's set under them.
 */
function LetterFigure({ count, set }: { count: number; set: string | undefined }) {
  return (
    <div className={styles['figure']}>
      <p className={styles['count']}>
        <span className={styles['number']}>{figure(count)}</span> {wordsAfter(count)}
      </p>
      {set !== undefined && <p className={styles['set']}>{set}</p>}
    </div>
  );
}

/** Its PDF and Word file, as its head's ways. */
function LetterDownloads({ file }: { file: Downloadable }) {
  const { making, download } = useDownloads(file);
  return <DownloadWays making={making} onDownload={(kind) => void download(kind)} />;
}

/** The letter as it's written, with more than one profile each one's own, as it prints beside. */
function LetterShown({
  shown,
  letters,
  set,
  count,
  onWords,
  onGone,
  onChoose,
}: {
  shown: Shown;
  letters: Letters;
  set: SetLetter | undefined;
  count: number;
  onWords: (words: Words) => void;
  onGone: () => void;
  onChoose: (profileId: string) => void;
}) {
  const { here, names, inUse, profile, fit } = shown;
  const { letter } = here;
  const using = names.find(({ id }) => id === inUse)?.name;
  return (
    <LetterView
      key={letter.profileId}
      here={here}
      letters={letters}
      onWords={onWords}
      onGone={onGone}
      printed={
        <div className={styles['beside']}>
          <LetterSheet set={set} count={count} />
          {fit !== undefined && (
            <section className={styles['resume']} aria-labelledby="this-jobs-fit">
              <h2 id="this-jobs-fit" className={styles['heading']}>
                How you fit this job
              </h2>
              <FitView fit={fit} named={names.length > 1 ? profile.name : undefined} />
            </section>
          )}
        </div>
      }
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
                if (typeof key === 'string' && key !== letter.profileId) onChoose(key);
              }}
            />
          </div>
        )
      }
    />
  );
}
