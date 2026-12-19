import { useEffect, useRef, useState } from 'react';
import { A4 } from '../../documents/pages';
import type { Faces } from '../../documents/plain';
import type { TemplateId } from '../../documents/template-ids';
import { TEMPLATES, type FacesByTypeface } from '../../documents/templates';
import type { Typeface } from '../../documents/typefaces';
import { Failure } from '../../errors/Failure';
import { ERRORS, withCode } from '../../errors/errors';
import { logger } from '../../lib/logger';
import type { Profile } from '../../profiles/profile';
import { Select } from '../../ui/components/Select';
import { Loading } from '../../ui/components/Skeleton';
import { showToast, Toasts } from '../../ui/components/Toast';
import type { Job } from '../../jobs/job';
import type { KeptPosting } from '../../jobs/postings';
import { PageBody } from '../PageHead';
import type { ProfileName } from '../profile/changes';
import { useOpen, usePart } from '../router';
import type { ForAJob, Tailorings } from './tailorings';
import styles from './documents-page.module.css';
import { everyFaces } from './every-faces';
import { ForJobs } from './ForJobs';
import { JobLetter } from './JobLetter';
import { JobResume } from './JobResume';
import { type JobRow, rowsOf } from './job-rows';
import type { LetterForAJob, Letters } from './letters';
import { Controls, FAILURES, isBlank, ResumeView, type SetPages, useResumeSet } from './ResumeView';
import { DocumentsHead } from './DocumentsHead';
import { resumeSentence } from './head-words';
import { fileNameOf, nameOf, paperNameOf } from './resume-words';
import { useDownloads } from './use-downloads';
import { SampleResume } from './SampleResume';
import { TemplatePicker } from './TemplatePicker';

/** What the Documents page reads a resume from, and saves its PDF with. */
export interface DocumentServices {
  /** The profile in use, the one forms get; null where there's none. */
  read: () => Promise<Profile | null>;
  /** Every profile's id and name, in the order they were made. */
  list: () => Promise<readonly ProfileName[]>;
  /** A profile; null where it's gone. */
  open: (profileId: string) => Promise<Profile | null>;
  /** A typeface's faces, as a resume is set in them. */
  faces: (typeface: Typeface) => Promise<Faces>;
  /** The template every profile's resume is set in. */
  chosenTemplate: () => Promise<TemplateId>;
  /** Keeps a template as the one every profile's resume is set in. */
  keepTemplate: (template: TemplateId) => Promise<void>;
  /** Hands the browser a file to save. */
  save: (name: string, bytes: Uint8Array, type: string) => void;
  /** Opens setup's resume step, for someone with no profile yet. */
  addResume: () => void;
  /** Opens the Profiles page showing a profile. */
  openProfile: (profileId: string) => void;
  /** A job in the feed, for its page here; none where it's gone. */
  job: (jobId: string) => Promise<Job | undefined>;
  /** A job's posting as the feed keeps it; none where it hasn't been read. */
  posting: (jobId: string) => Promise<KeptPosting | undefined>;
  /** Each job's resume, tailored to it and kept. */
  tailorings: Tailorings;
  /** Each job's cover letter, kept as they left it. */
  letters: Letters;
  /** Each story's name, by its entry's id, as the Stories page names it. */
  storyNames: () => Promise<ReadonlyMap<string, string>>;
}

/**
 * A profile to show as a resume, every typeface's faces, each template's in its own, and the jobs
 * it has a resume tailored to or a letter written for.
 */
interface Resume {
  readonly profile: Profile;
  readonly faces: FacesByTypeface;
  readonly forJobs: readonly JobRow[];
}

/** Undefined while it's read; null with no profile; "unread" where it can't be read or set. */
type Shown = Resume | null | 'unread' | undefined;

/** Every profile, and the one forms get. */
interface Listed {
  readonly names: readonly ProfileName[];
  readonly inUse: string;
}

/**
 * The jobs a profile has a tailored resume or a letter for; none of either where they can't be
 * read, as the resume is whole.
 */
async function jobsOf(
  { tailorings, letters }: Pick<DocumentServices, 'tailorings' | 'letters'>,
  profile: Profile,
): Promise<JobRow[]> {
  const [resumes, written] = await Promise.all([
    tailorings.forJobs(profile).catch((error: unknown): ForAJob[] => {
      logger.warn('Documents: the jobs a resume is tailored to couldn’t be read', error);
      return [];
    }),
    letters.forJobs(profile).catch((error: unknown): LetterForAJob[] => {
      logger.warn('Documents: the jobs a cover letter is written for couldn’t be read', error);
      return [];
    }),
  ]);
  return rowsOf(resumes, written);
}

/**
 * The profile in use as a resume, every profile, and the template; with no profile, the template
 * and the faces a made-up resume is set in, none where they can't be read.
 */
async function opening({
  read,
  list,
  faces,
  chosenTemplate,
  tailorings,
  letters,
}: Pick<
  DocumentServices,
  'read' | 'list' | 'faces' | 'chosenTemplate' | 'tailorings' | 'letters'
>) {
  // Without a profile the faces only set a made-up resume, so one that can't be read leaves it
  // out. A template that can't be read is Plain, the one each profile starts with.
  const reading = read();
  const [profile, names, set, template, forJobs] = await Promise.all([
    reading,
    list(),
    everyFaces(faces).catch((error: unknown) => {
      logger.warn('Documents: the resume’s fonts couldn’t be read', error);
      return undefined;
    }),
    chosenTemplate().catch((error: unknown): TemplateId => {
      logger.warn('Documents: the chosen template couldn’t be read', error);
      return 'plain';
    }),
    reading.then((theirs) => (theirs === null ? [] : jobsOf({ tailorings, letters }, theirs))),
  ]);
  if (profile === null) return { resume: null, faces: set, template } as const;
  if (set === undefined) throw new Error('The faces a resume is set in couldn’t be read.');
  return {
    resume: { profile, faces: set, forJobs },
    listed: { names, inUse: profile.id },
    template,
  };
}

/**
 * The Documents page: where its address names a job, the job's resume, or its cover letter where
 * it names that; else the profile's resume.
 */
export function DocumentsPage(services: DocumentServices) {
  const jobId = useOpen();
  const part = usePart();
  if (jobId === undefined) return <ProfileResume {...services} />;
  // A job's own page isn't what the head counts: it keeps the page's name as a plain heading.
  return (
    <PageBody plain="Documents">
      {part === 'letter' ? (
        <JobLetter key={jobId} jobId={jobId} {...services} />
      ) : (
        <JobResume key={jobId} jobId={jobId} {...services} />
      )}
    </PageBody>
  );
}

/**
 * The Documents page (SPEC 4.5): the profile in use as a resume, each page as it prints, in the
 * template chosen, and its PDF to download. It's read and set each time the page opens, so a
 * change made on the Profiles page shows here. With more than one profile, a select shows another,
 * which changes nothing about the one forms get. The template chosen is kept for every profile.
 * Under its lead, the jobs the profile shown is tailored to, each a way to its own page. With no
 * profile, a made-up resume in the template chosen, for one to be picked before theirs is in.
 */
function ProfileResume({
  read,
  list,
  open,
  faces,
  chosenTemplate,
  keepTemplate,
  save,
  addResume,
  openProfile,
  tailorings,
  letters,
}: DocumentServices) {
  const [shown, setShown] = useState<Shown>();
  const [listed, setListed] = useState<Listed>();
  const [template, setTemplate] = useState<TemplateId>('plain');
  /** With no profile, the faces the made-up resume is set in; none where they can't be read. */
  const [sample, setSample] = useState<FacesByTypeface>();
  /** Whether the pages shown took others' place at a press: another template or profile. */
  const [swapped, setSwapped] = useState(false);
  /** The profile last chosen in the select: one chosen before it and read after isn't shown. */
  const chosen = useRef<string>(undefined);
  useEffect(() => {
    let reading = true;
    opening({ read, list, faces, chosenTemplate, tailorings, letters }).then(
      (opened) => {
        if (!reading) return;
        setTemplate(opened.template);
        if (opened.resume === null) {
          setSample(opened.faces);
          setShown(null);
          return;
        }
        chosen.current = opened.resume.profile.id;
        setShown(opened.resume);
        setListed(opened.listed);
      },
      (error: unknown) => {
        logger.error('Documents: the resume couldn’t be opened', error);
        if (reading) setShown('unread');
      },
    );
    return () => {
      reading = false;
    };
  }, [read, list, faces, chosenTemplate, tailorings, letters]);

  const choose = async (from: Resume, profileId: string) => {
    chosen.current = profileId;
    const opened = await open(profileId).catch((error: unknown) => {
      logger.error('Documents: a profile couldn’t be opened as a resume', error);
      return null;
    });
    const forJobs = opened === null ? [] : await jobsOf({ tailorings, letters }, opened);
    if (chosen.current !== profileId) return;
    if (opened === null) {
      chosen.current = from.profile.id;
      showToast({ text: withCode(ERRORS.resumeUnopened) });
      return;
    }
    setSwapped(true);
    setShown({ profile: opened, faces: from.faces, forJobs });
  };

  // Shown at once; where it can't be kept, the one before it comes back, to be chosen again.
  const pickTemplate = (picked: TemplateId) => {
    const before = template;
    setSwapped(true);
    setTemplate(picked);
    keepTemplate(picked).catch((error: unknown) => {
      logger.error('Documents: the chosen template couldn’t be kept', error);
      setTemplate((now) => (now === picked ? before : now));
      showToast({ text: withCode(ERRORS.templateUnkept) });
    });
  };

  if (shown === null) {
    return (
      <>
        <DocumentsHead
          shown="none"
          onStart={() => {
            addResume();
          }}
        />
        <PageBody>
          {sample !== undefined && (
            <SampleResume
              faces={sample}
              template={template}
              swapped={swapped}
              onTemplate={pickTemplate}
            />
          )}
        </PageBody>
        <Toasts />
      </>
    );
  }
  if (shown === 'unread') {
    return (
      <>
        <DocumentsHead shown="unread" />
        <PageBody>
          <div className={styles['page']}>
            <Failure error={ERRORS.resumeUnshown} className={styles['problem']} step="documents" />
          </div>
        </PageBody>
      </>
    );
  }
  if (shown === undefined) {
    return (
      <>
        <DocumentsHead shown="loading" />
        <PageBody>
          <Loading label="Loading your resume">
            <div className={`${styles['page'] ?? ''} ${styles['columns'] ?? ''}`}>
              <Controls>
                <TemplatePicker chosen={null} firsts={{}} paper={A4} />
              </Controls>
              <div className={styles['pages']}>
                <div className={`${styles['sheet'] ?? ''} ${styles['blankSheet'] ?? ''}`} />
              </div>
            </div>
          </Loading>
        </PageBody>
      </>
    );
  }
  return (
    <ResumeShown
      shown={shown}
      listed={listed}
      template={template}
      swapped={swapped}
      onChoose={(profileId) => void choose(shown, profileId)}
      onTemplate={pickTemplate}
      save={save}
      openProfile={openProfile}
    />
  );
}

/** The Documents page once a profile is read: the profile shown as a resume, set in the template. */
function ResumeShown({
  shown,
  listed,
  template,
  swapped,
  onChoose,
  onTemplate,
  save,
  openProfile,
}: {
  shown: Resume;
  listed: Listed | undefined;
  template: TemplateId;
  /** Whether its pages took others' place at a press. */
  swapped: boolean;
  /** Shows another profile. */
  onChoose: (profileId: string) => void;
  onTemplate: (template: TemplateId) => void;
  save: DocumentServices['save'];
  openProfile: DocumentServices['openProfile'];
}) {
  const { profile } = shown;
  const typeset = useResumeSet(profile, shown.faces, template);
  const using = listed?.names.find(({ id }) => id === listed.inUse)?.name;
  const select = listed !== undefined && listed.names.length > 1 && (
    <div className={styles['choose']}>
      <Select
        label="Profile"
        options={listed.names.map(({ id, name }) => ({ id, label: name }))}
        value={profile.id}
        help={
          profile.id === listed.inUse || using === undefined
            ? 'Forms get this one.'
            : `Forms get ${using}.`
        }
        onChange={(key) => {
          if (typeof key === 'string' && key !== profile.id) onChoose(key);
        }}
      />
    </div>
  );
  const { set } = typeset;
  // The one shown is named where there's more than one.
  const named = listed !== undefined && listed.names.length > 1 ? profile.name : undefined;
  return (
    <>
      {set === undefined ? (
        // It can't be set in this template: the body says so, under the picker.
        <DocumentsHead shown="unread" />
      ) : set.pages.every(isBlank) ? (
        <DocumentsHead
          shown="blank"
          onStart={() => {
            openProfile(profile.id);
          }}
        />
      ) : (
        <SetHead
          profile={profile}
          set={set}
          faces={shown.faces}
          sentence={resumeSentence(TEMPLATES[template].name, paperNameOf(set.pages), named)}
          save={save}
        />
      )}
      <PageBody>
        <div className={`${styles['page'] ?? ''} ${styles['columns'] ?? ''}`}>
          <ResumeView
            profile={profile}
            faces={shown.faces}
            template={template}
            typeset={typeset}
            onTemplate={onTemplate}
            save={save}
            openProfile={openProfile}
            headed
            swapped={swapped}
            above={
              <>
                {select}
                <ForJobs key={profile.id} jobs={shown.forJobs} />
              </>
            }
          />
        </div>
      </PageBody>
      <Toasts />
    </>
  );
}

/** The head over a resume that's set: its pages, and its PDF and Word file to download. */
function SetHead({
  profile,
  set,
  faces,
  sentence,
  save,
}: {
  profile: Profile;
  set: SetPages;
  faces: FacesByTypeface;
  sentence: string;
  save: DocumentServices['save'];
}) {
  const { making, download } = useDownloads({
    set: set.resume,
    pages: set.pages,
    faces,
    title: nameOf(profile),
    fileName: (kind) => fileNameOf(profile, kind),
    failures: FAILURES,
    save,
  });
  return (
    <DocumentsHead
      shown={{
        pages: set.pages.length,
        sentence,
        making,
        onDownload: (kind) => void download(kind),
      }}
    />
  );
}
