import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Offer } from '../../ai/offer';
import type { NoRoute } from '../../ai/router';
import type { FacesByTypeface } from '../../documents/templates';
import type { TemplateId } from '../../documents/template-ids';
import { Failure } from '../../errors/Failure';
import { ERRORS, withCode } from '../../errors/errors';
import type { Job } from '../../jobs/job';
import { logger } from '../../lib/logger';
import type { Profile } from '../../profiles/profile';
import { tailored } from '../../tailoring/changes';
import type { KeptTailoring } from '../../tailoring/kept-tailorings';
import { Select } from '../../ui/components/Select';
import { Loading, Skeleton } from '../../ui/components/Skeleton';
import { showToast, Toasts } from '../../ui/components/Toast';
import { hrefOf } from '../router';
import type { DocumentServices } from './DocumentsPage';
import styles from './documents-page.module.css';
import { everyFaces } from './every-faces';
import { Back } from '../Back';
import { PageBody } from '../PageHead';
import { JobGone, JobNamed } from './JobHeader';
import { ResumeView, useResumeSet } from './ResumeView';
import { TailoringAsk } from './TailoringAsk';
import { TailoringChanges } from './TailoringChanges';

/*
 * The Documents page for one job (`#/documents/<job id>`): the job named as its detail names it,
 * the changes that tailor the resume to it, each beside the person's own line with its switch,
 * and the resume they make, as chosen, to download. Opening it keeps code's order at once; what
 * they press is kept with the job and the profile until either changes. Their profile itself
 * never changes here.
 */

/** A job's resume, shown: the job, the profile, its tailoring and its switches as pressed. */
interface Shown {
  readonly job: Job;
  readonly profile: Profile;
  /** Kept; or why there's nothing to tailor to, where their resume as it is is the job's. */
  readonly tailoring: KeptTailoring | Untailored;
  readonly on: readonly boolean[];
  /** What asking their AI would be, where it hasn't been asked and an AI of theirs can. */
  readonly offer: Offer | undefined;
  /** Why none of their AIs can be asked now, where it hasn't been asked. */
  readonly why: NoRoute | undefined;
  /** Their AI's tailoring, where it's being asked for as the page opens. */
  readonly asking: Promise<KeptTailoring> | undefined;
  readonly faces: FacesByTypeface;
  readonly stories: ReadonlyMap<string, string>;
  /** Every profile's id and name, and the one forms get. */
  readonly names: readonly { id: string; name: string }[];
  readonly inUse: string;
}

/** Why a job has nothing to tailor to: its board gave only the title, or it isn't read. */
type Untailored = 'title only' | 'posting unread';

const UNTAILORED: Record<Untailored, string> = {
  'title only': 'Its board gave only the title, so there’s nothing to tailor it to.',
  'posting unread': 'Its posting hasn’t been read yet, so there’s nothing to tailor it to.',
};

/** A job with no profile to tailor to it. */
interface Unprofiled {
  readonly job: Job;
  readonly profile: null;
}

/** Undefined while it's read; "gone" where the job is; "unread" where something can't be read. */
type Here = Shown | Unprofiled | 'gone' | 'unread' | undefined;

type Reads = Pick<
  DocumentServices,
  | 'read'
  | 'list'
  | 'open'
  | 'faces'
  | 'chosenTemplate'
  | 'job'
  | 'posting'
  | 'tailorings'
  | 'storyNames'
>;

/** Why a job's tailoring didn't open: a posting with words opens one, so it's said as unread. */
async function untailored(jobId: string, reads: Reads): Promise<Untailored> {
  const posting = await reads.posting(jobId);
  if (posting === undefined) return 'posting unread';
  if (posting.parts.length === 0) return 'title only';
  throw new Error('That job’s tailoring couldn’t be opened.');
}

/** What the page for a job shows, for the profile named or else the one in use. */
async function openingFor(jobId: string, reads: Reads, profileId?: string) {
  const [job, names, inUse, faces, template, stories] = await Promise.all([
    reads.job(jobId),
    reads.list(),
    reads.read(),
    everyFaces(reads.faces),
    // A template that can't be read is Plain, the one each profile starts with.
    reads.chosenTemplate().catch((error: unknown): TemplateId => {
      logger.warn('Documents: the chosen template couldn’t be read', error);
      return 'plain';
    }),
    reads.storyNames(),
  ]);
  if (job === undefined) return { here: 'gone' as const, template };
  if (inUse === null) return { here: { job, profile: null }, template };
  const profile = profileId === undefined ? inUse : await reads.open(profileId);
  if (profile === null) throw new Error('That profile couldn’t be read.');
  const found = await reads.tailorings.open(jobId, profile.id);
  const tailoring = found?.tailoring ?? (await untailored(jobId, reads));
  const shown: Shown = {
    job,
    profile,
    tailoring,
    on: typeof tailoring === 'string' ? [] : tailoring.on,
    offer: found?.offer,
    why: found?.why,
    asking: found?.asking,
    faces,
    stories,
    names,
    inUse: inUse.id,
  };
  return { here: shown, template };
}

export function JobResume({ jobId, ...services }: DocumentServices & { jobId: string }) {
  const { read, list, open, faces, chosenTemplate, job, posting, tailorings, storyNames } =
    services;
  const [here, setHere] = useState<Here>();
  const [template, setTemplate] = useState<TemplateId>('plain');
  /** Whether the pages shown took others' place at a press: another template or profile. */
  const [swapped, setSwapped] = useState(false);
  /** The profile last chosen in the select: one chosen before it and read after isn't shown. */
  const chosen = useRef<string>(undefined);
  const changesHeading = useRef<HTMLHeadingElement>(null);
  // Their AI's tailoring is the page's once it comes, switches and all, for the profile it's of.
  const asked = useCallback((kept: KeptTailoring) => {
    setHere((now) =>
      typeof now === 'object' && 'tailoring' in now && now.profile.id === kept.profileId
        ? { ...now, tailoring: kept, on: kept.on, offer: undefined, asking: undefined }
        : now,
    );
  }, []);
  useEffect(() => {
    let reading = true;
    const reads = { read, list, open, faces, chosenTemplate, job, posting, tailorings, storyNames };
    openingFor(jobId, reads).then(
      (opened) => {
        if (!reading) return;
        setHere(opened.here);
        setTemplate(opened.template);
      },
      (error: unknown) => {
        logger.error('Documents: a job’s resume couldn’t be opened', error);
        if (reading) setHere('unread');
      },
    );
    return () => {
      reading = false;
    };
  }, [jobId, read, list, open, faces, chosenTemplate, job, posting, tailorings, storyNames]);

  if (here === 'gone') return <JobGone />;
  const toJob = <Back to={hrefOf('jobs', jobId)}>Back to the job</Back>;
  if (here === undefined) {
    return (
      <PageBody one="Documents">
        <div className={styles['page']}>
          {toJob}
          <Loading label="Loading this job’s resume">
            <div className={styles['changesLoading']}>
              <Skeleton type="title" />
              <Skeleton type="body" />
              <Skeleton type="body" />
              <Skeleton type="body" />
            </div>
            <div className={`${styles['sheet'] ?? ''} ${styles['blankSheet'] ?? ''}`} />
          </Loading>
        </div>
      </PageBody>
    );
  }
  if (here === 'unread') {
    return (
      <PageBody one="Documents">
        <div className={styles['page']}>
          {toJob}
          <Failure error={ERRORS.tailoringUnshown} className={styles['problem']} step="documents" />
        </div>
      </PageBody>
    );
  }
  const named = <JobNamed of="Your resume for" job={here.job} />;
  if (here.profile === null) {
    return (
      <PageBody one="Documents">
        <div className={styles['page']}>
          {toJob}
          {named}
          <p className={styles['said']}>
            Add your resume on the Profiles page, and it can be tailored to this job here.
          </p>
        </div>
      </PageBody>
    );
  }

  const choose = async (profileId: string) => {
    chosen.current = profileId;
    const reads = { read, list, open, faces, chosenTemplate, job, posting, tailorings, storyNames };
    const opened = await openingFor(jobId, reads, profileId).catch((error: unknown) => {
      logger.error('Documents: a job’s resume couldn’t be opened for another profile', error);
      return undefined;
    });
    if (chosen.current !== profileId) return;
    if (opened === undefined || typeof opened.here !== 'object' || opened.here.profile === null) {
      chosen.current = here.profile.id;
      showToast({ text: withCode(ERRORS.resumeUnopened) });
      return;
    }
    setSwapped(true);
    setHere(opened.here);
  };

  // Shown at once; kept for next time, or said where it can't be, as pressed until they leave.
  const press = (on: boolean[]) => {
    setHere({ ...here, on });
    void tailorings.choose(jobId, here.profile.id, on).then((kept) => {
      if (!kept) showToast({ text: withCode(ERRORS.tailoringUnkept) });
    });
  };

  // Shown at once; where it can't be kept, the one before it comes back, to be chosen again.
  const pickTemplate = (picked: TemplateId) => {
    const before = template;
    setSwapped(true);
    setTemplate(picked);
    services.keepTemplate(picked).catch((error: unknown) => {
      logger.error('Documents: the chosen template couldn’t be kept', error);
      setTemplate((now) => (now === picked ? before : now));
      showToast({ text: withCode(ERRORS.templateUnkept) });
    });
  };

  const choices = (
    <>
      {here.names.length > 1 && (
        <div className={styles['choose']}>
          <Select
            label="Profile"
            options={here.names.map(({ id, name }) => ({ id, label: name }))}
            value={here.profile.id}
            help={profileHelp(here)}
            onChange={(key) => {
              if (typeof key === 'string' && key !== here.profile.id) void choose(key);
            }}
          />
        </div>
      )}
      {typeof here.tailoring === 'object' && (
        <TailoringAsk
          key={here.profile.id}
          jobId={jobId}
          tailoring={here.tailoring}
          offer={here.offer}
          why={here.why}
          asking={here.asking}
          ask={tailorings.ask}
          onAsked={asked}
          changes={changesHeading}
        />
      )}
      {typeof here.tailoring === 'object' &&
        (here.tailoring.changes.length > 0 ? (
          <TailoringChanges
            profile={here.profile}
            changes={here.tailoring.changes}
            on={here.on}
            stories={here.stories}
            onChoose={press}
            heading={changesHeading}
          />
        ) : (
          <p className={styles['said']}>Your resume already leads with what this job asks.</p>
        ))}
    </>
  );

  return (
    <PageBody one="Documents">
      <div className={styles['page']}>
        {toJob}
        {named}
        {typeof here.tailoring === 'string' ? (
          <p className={styles['said']}>{UNTAILORED[here.tailoring]}</p>
        ) : (
          <p className={styles['lead']}>
            What you choose here makes this job’s resume. Your profile stays as it is.
          </p>
        )}
        <ThisJobsResume
          shown={here}
          chosen={choices}
          template={template}
          swapped={swapped}
          onTemplate={pickTemplate}
          save={services.save}
          openProfile={services.openProfile}
        />
        <Toasts />
      </div>
    </PageBody>
  );
}

/** The select's help, as the Documents page says it: which profile forms get. */
function profileHelp({ names, inUse, profile }: Shown) {
  const using = names.find(({ id }) => id === inUse)?.name;
  return profile.id === inUse || using === undefined
    ? 'Forms get this one.'
    : `Forms get ${using}.`;
}

/**
 * The resume the changes in use make, as the Documents page shows a resume, with what's chosen for
 * it over the picker: from 1280px, in a column beside its pages.
 */
function ThisJobsResume({
  shown: { profile, tailoring, on, faces },
  chosen,
  template,
  swapped,
  onTemplate,
  save,
  openProfile,
}: {
  shown: Shown;
  /** The profile, the ask and the changes, over the picker. */
  chosen: ReactNode;
  template: TemplateId;
  /** Whether its pages took others' place at a press. */
  swapped: boolean;
  onTemplate: (template: TemplateId) => void;
  save: DocumentServices['save'];
  openProfile: DocumentServices['openProfile'];
}) {
  const resume = useMemo(
    () =>
      tailored(
        profile,
        (typeof tailoring === 'string' ? [] : tailoring.changes).filter((_, at) => on[at] === true),
      ),
    [profile, tailoring, on],
  );
  const typeset = useResumeSet(resume, faces, template);
  return (
    <div className={styles['chosen']}>
      <ResumeView
        profile={resume}
        faces={faces}
        template={template}
        typeset={typeset}
        onTemplate={onTemplate}
        save={save}
        openProfile={openProfile}
        above={chosen}
        title="This job’s resume"
        swapped={swapped}
      />
    </div>
  );
}
