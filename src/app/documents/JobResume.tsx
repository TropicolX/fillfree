import { useEffect, useMemo, useRef, useState } from 'react';
import type { FacesByTypeface } from '../../documents/templates';
import type { TemplateId } from '../../documents/template-ids';
import { Failure } from '../../errors/Failure';
import { ERRORS, withCode } from '../../errors/errors';
import type { Job } from '../../jobs/job';
import type { Profile } from '../../profiles/profile';
import { tailored } from '../../tailoring/changes';
import type { KeptTailoring } from '../../tailoring/kept-tailorings';
import { Select } from '../../ui/components/Select';
import { Loading, Skeleton } from '../../ui/components/Skeleton';
import { showToast, Toasts } from '../../ui/components/Toast';
import feed from '../feed/feed.module.css';
import { hrefOf } from '../router';
import type { DocumentServices } from './DocumentsPage';
import styles from './documents-page.module.css';
import { everyFaces } from './every-faces';
import { ResumeView } from './ResumeView';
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
  /** Undefined where its posting has no words to tailor to: their resume is the job's. */
  readonly tailoring: KeptTailoring | undefined;
  readonly on: readonly boolean[];
  readonly faces: FacesByTypeface;
  readonly stories: ReadonlyMap<string, string>;
  /** Every profile's id and name, and the one forms get. */
  readonly names: readonly { id: string; name: string }[];
  readonly inUse: string;
}

/** A job with no profile to tailor to it. */
interface Unprofiled {
  readonly job: Job;
  readonly profile: null;
}

/** Undefined while it's read; "gone" where the job is; "unread" where something can't be read. */
type Here = Shown | Unprofiled | 'gone' | 'unread' | undefined;

type Reads = Pick<
  DocumentServices,
  'read' | 'list' | 'open' | 'faces' | 'chosenTemplate' | 'job' | 'tailorings' | 'storyNames'
>;

/** What the page for a job shows, for the profile named or else the one in use. */
async function openingFor(jobId: string, reads: Reads, profileId?: string) {
  const [job, names, inUse, faces, template, stories] = await Promise.all([
    reads.job(jobId),
    reads.list(),
    reads.read(),
    everyFaces(reads.faces),
    // A template that can't be read is Plain, the one each profile starts with.
    reads.chosenTemplate().catch((): TemplateId => 'plain'),
    reads.storyNames(),
  ]);
  if (job === undefined) return { here: 'gone' as const, template };
  if (inUse === null) return { here: { job, profile: null }, template };
  const profile = profileId === undefined ? inUse : await reads.open(profileId);
  if (profile === null) throw new Error('That profile couldn’t be read.');
  const tailoring = (await reads.tailorings.open(jobId, profile.id))?.tailoring;
  const shown: Shown = {
    job,
    profile,
    tailoring,
    on: tailoring?.on ?? [],
    faces,
    stories,
    names,
    inUse: inUse.id,
  };
  return { here: shown, template };
}

export function JobResume({ jobId, ...services }: DocumentServices & { jobId: string }) {
  const { read, list, open, faces, chosenTemplate, job, tailorings, storyNames } = services;
  const [here, setHere] = useState<Here>();
  const [template, setTemplate] = useState<TemplateId>('plain');
  /** The profile last chosen in the select: one chosen before it and read after isn't shown. */
  const chosen = useRef<string>(undefined);
  useEffect(() => {
    let reading = true;
    const reads = { read, list, open, faces, chosenTemplate, job, tailorings, storyNames };
    openingFor(jobId, reads).then(
      (opened) => {
        if (!reading) return;
        setHere(opened.here);
        setTemplate(opened.template);
      },
      () => {
        if (reading) setHere('unread');
      },
    );
    return () => {
      reading = false;
    };
  }, [jobId, read, list, open, faces, chosenTemplate, job, tailorings, storyNames]);

  const back = (to: string, words: string) => (
    <a className={feed['back']} href={to}>
      <svg className={feed['chevron']} viewBox="0 0 24 24" aria-hidden="true">
        <path d="M14.5 6l-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {words}
    </a>
  );

  if (here === 'gone') {
    return (
      <div className={styles['page']}>
        {back(hrefOf('documents'), 'Back to Documents')}
        <div className={feed['named']}>
          <h2 className={feed['detailTitle']}>That job isn’t here</h2>
          <p className={feed['detailFacts']}>It may have gone from your feed.</p>
        </div>
      </div>
    );
  }
  const toJob = back(hrefOf('jobs', jobId), 'Back to the job');
  if (here === undefined) {
    return (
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
    );
  }
  if (here === 'unread') {
    return (
      <div className={styles['page']}>
        {toJob}
        <Failure error={ERRORS.tailoringUnshown} className={styles['problem']} step="documents" />
      </div>
    );
  }
  const named = (
    <header className={feed['named']}>
      <span className={feed['eyebrow']}>Your resume for</span>
      <h2 className={feed['detailTitle']}>{here.job.title}</h2>
      <p className={feed['detailMeta']}>
        {[here.job.company, here.job.place].filter(Boolean).join(' · ')}
      </p>
    </header>
  );
  if (here.profile === null) {
    return (
      <div className={styles['page']}>
        {toJob}
        {named}
        <p className={styles['said']}>
          Add your resume on the Profiles page, and it can be tailored to this job here.
        </p>
      </div>
    );
  }

  const choose = async (profileId: string) => {
    chosen.current = profileId;
    const reads = { read, list, open, faces, chosenTemplate, job, tailorings, storyNames };
    const opened = await openingFor(jobId, reads, profileId).catch(() => undefined);
    if (chosen.current !== profileId) return;
    if (opened === undefined || typeof opened.here !== 'object' || opened.here.profile === null) {
      chosen.current = here.profile.id;
      showToast({ text: withCode(ERRORS.resumeUnopened) });
      return;
    }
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
    setTemplate(picked);
    services.keepTemplate(picked).catch(() => {
      setTemplate((now) => (now === picked ? before : now));
      showToast({ text: withCode(ERRORS.templateUnkept) });
    });
  };

  return (
    <div className={styles['page']}>
      {toJob}
      {named}
      {here.tailoring === undefined ? (
        <p className={styles['said']}>
          Its board gave only the title, so there’s nothing to tailor it to.
        </p>
      ) : (
        <p className={styles['lead']}>
          What you choose here makes this job’s resume. Your profile stays as it is.
        </p>
      )}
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
      {here.tailoring !== undefined && here.tailoring.changes.length > 0 && (
        <TailoringChanges
          profile={here.profile}
          changes={here.tailoring.changes}
          on={here.on}
          stories={here.stories}
          onChoose={press}
        />
      )}
      <ThisJobsResume
        shown={here}
        template={template}
        onTemplate={pickTemplate}
        save={services.save}
        openProfile={services.openProfile}
      />
      <Toasts />
    </div>
  );
}

/** The select's help, as the Documents page says it: which profile forms get. */
function profileHelp({ names, inUse, profile }: Shown) {
  const using = names.find(({ id }) => id === inUse)?.name;
  return profile.id === inUse || using === undefined
    ? 'Forms get this one.'
    : `Forms get ${using}.`;
}

/** The resume the changes in use make, as the Documents page shows a resume. */
function ThisJobsResume({
  shown: { profile, tailoring, on, faces },
  template,
  onTemplate,
  save,
  openProfile,
}: {
  shown: Shown;
  template: TemplateId;
  onTemplate: (template: TemplateId) => void;
  save: DocumentServices['save'];
  openProfile: DocumentServices['openProfile'];
}) {
  const resume = useMemo(
    () =>
      tailored(
        profile,
        (tailoring?.changes ?? []).filter((_, at) => on[at] === true),
      ),
    [profile, tailoring, on],
  );
  return (
    <section className={styles['resume']} aria-labelledby="this-jobs-resume">
      <h2 id="this-jobs-resume" className={styles['heading']}>
        This job’s resume
      </h2>
      <ResumeView
        profile={resume}
        faces={faces}
        template={template}
        onTemplate={onTemplate}
        save={save}
        openProfile={openProfile}
      />
    </section>
  );
}
