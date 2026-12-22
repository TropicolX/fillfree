import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { pagesOf, paperFor, type Page } from '../../documents/pages';
import type { SetResume } from '../../documents/plain';
import { TEMPLATE_IDS, type TemplateId } from '../../documents/template-ids';
import { TEMPLATES, type FacesByTypeface } from '../../documents/templates';
import { Failure } from '../../errors/Failure';
import { ERRORS } from '../../errors/errors';
import { logger } from '../../lib/logger';
import type { Profile } from '../../profiles/profile';
import { Notice } from '../../ui/components/OneForYou';
import styles from './documents-page.module.css';
import { Sheets } from './Sheets';
import { fileNameOf, lackingIn, lackingWords, nameOf } from './resume-words';
import { TemplatePicker } from './TemplatePicker';
import type { Downloadable } from './use-downloads';

/**
 * A profile set in a template: its blocks, for a Word file, its pages, and the characters its
 * faces lack.
 */
export interface SetPages {
  readonly resume: SetResume;
  readonly pages: readonly Page[];
  readonly missing: readonly string[];
}

/** A profile's set in each template, made the first time it's asked for. */
type SetIn = (template: TemplateId) => SetPages;

function setsOf(profile: Profile, faces: FacesByTypeface): SetIn {
  const made = new Map<TemplateId, SetPages>();
  return (template) => {
    const known = made.get(template);
    if (known !== undefined) return known;
    const resume = TEMPLATES[template].set(profile, faces);
    const { pages } = pagesOf(resume.layout, resume.flows);
    const set = { resume, pages, missing: lackingIn(pages) };
    made.set(template, set);
    return set;
  };
}

/** A profile set in a template; none where it can't be. */
function setOrNot(setIn: SetIn, template: TemplateId): SetPages | undefined {
  try {
    return setIn(template);
  } catch (error) {
    logger.error(`Documents: a resume couldn’t be set in ${template}`, error);
    return undefined;
  }
}

/** Waits for the next task, so what's on screen is drawn before more is worked out. */
const aTask = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });

/**
 * Each template's first page, once it's set: one template a task, after the pages, as setting
 * one takes tens of milliseconds. The one shown is known already.
 */
function useFirsts(setIn: SetIn | undefined): Partial<Record<TemplateId, Page>> {
  const [firsts, setFirsts] = useState<{
    readonly of: SetIn | undefined;
    readonly pages: Partial<Record<TemplateId, Page>>;
  }>({ of: setIn, pages: {} });
  useEffect(() => {
    if (setIn === undefined) return;
    const drawing = new AbortController();
    void (async () => {
      for (const template of TEMPLATE_IDS) {
        await aTask();
        if (drawing.signal.aborted) return;
        // One that can't be set stays a blank sheet; choosing it says so.
        const first = setOrNot(setIn, template)?.pages[0];
        if (first === undefined) continue;
        setFirsts((was) => ({
          of: setIn,
          pages: { ...(was.of === setIn ? was.pages : {}), [template]: first },
        }));
      }
    })();
    return () => {
      drawing.abort();
    };
  }, [setIn]);
  return firsts.of === setIn ? firsts.pages : {};
}

/** A profile as set in the template chosen, and each template's first page, for the picker. */
export interface ResumeSet {
  /** The profile set in the template chosen; none where it can't be. */
  readonly set: SetPages | undefined;
  readonly firsts: Partial<Record<TemplateId, Page>>;
}

/**
 * A profile as set in a template, set again when the profile or the faces change, and each
 * template's first page as it's set. Each template is set once for a profile, so a template chosen
 * again is shown at once. Nothing's set until both are there, as a page reads them.
 */
export function useResumeSet(
  profile: Profile | undefined,
  faces: FacesByTypeface | undefined,
  template: TemplateId,
): ResumeSet {
  const setIn = useMemo(
    () => (profile === undefined || faces === undefined ? undefined : setsOf(profile, faces)),
    [profile, faces],
  );
  const firsts = useFirsts(setIn);
  return { set: setIn === undefined ? undefined : setOrNot(setIn, template), firsts };
}

/** What's said where a resume's PDF or Word file can't be made. */
const FAILURES = { pdf: ERRORS.resumeUnsaved, docx: ERRORS.resumeWordUnsaved } as const;

/** A resume's PDF and Word file, named for the person. */
export function resumeFile(
  profile: Profile,
  set: SetPages,
  faces: FacesByTypeface,
  save: Downloadable['save'],
): Downloadable {
  return {
    set: set.resume,
    pages: set.pages,
    faces,
    title: nameOf(profile),
    fileName: (kind) => fileNameOf(profile, kind),
    failures: FAILURES,
    save,
  };
}

/** Whether nothing's set on a page. */
export const isBlank = (page: Page) => page.placed.length === 0;

interface ResumeViewProps {
  readonly profile: Profile;
  /** Every typeface's faces, each template set in its own. */
  readonly faces: FacesByTypeface;
  /** The template it's set in. */
  readonly template: TemplateId;
  /** The profile as set in it, from `useResumeSet`. */
  readonly typeset: ResumeSet;
  readonly onTemplate: (template: TemplateId) => void;
  readonly openProfile: (profileId: string) => void;
  /**
   * What goes over the picker in its column: on the Documents page, the profile and its jobs; on a
   * job's page, what's chosen for the job's resume.
   */
  readonly above?: ReactNode;
  /**
   * Whether its pages took others' place at a press, another template or profile chosen: they
   * fade in where the others were. Still as the page opens.
   */
  readonly swapped?: boolean;
}

/**
 * A profile as a resume in the template chosen, under a head that says how many pages it runs to
 * and has its downloads, and that says so where nothing's set: the picker, what the faces lack,
 * and the pages, the picker and what goes over it in a column of its own and the pages in another,
 * which sit beside each other on a wide page.
 */
export function ResumeView({
  profile,
  faces,
  template,
  typeset: { set, firsts },
  onTemplate,
  openProfile,
  above,
  swapped = false,
}: ResumeViewProps) {
  const picker = (first?: Page) => (
    <TemplatePicker
      chosen={template}
      firsts={first === undefined ? firsts : { ...firsts, [template]: first }}
      faces={faces}
      paper={first?.paper ?? paperFor(profile)}
      onChoose={onTemplate}
    />
  );
  // The picker stays, for another template to be chosen.
  if (set === undefined) {
    return (
      <Controls above={above}>
        {picker()}
        <Failure error={ERRORS.resumeUnshown} className={styles['problem']} step="documents" />
      </Controls>
    );
  }
  const { pages, missing } = set;
  // No picker, as there's nothing to set in one; the head says where to add it.
  if (pages.every(isBlank)) return above === undefined ? null : <Controls above={above} />;
  const lacking = missing.length > 0 ? lackingWords(missing) : undefined;
  return (
    <>
      <Controls above={above}>{picker(pages[0])}</Controls>
      <div className={styles['pages']} data-swapped={swapped ? '' : undefined}>
        {lacking !== undefined && (
          <Notice
            title={lacking.title}
            action={{
              label: 'Open your profile',
              onPress: () => {
                openProfile(profile.id);
              },
            }}
          >
            {lacking.text}
          </Notice>
        )}
        <Sheets key={`${profile.id} ${template}`} pages={pages} faces={faces} />
      </div>
    </>
  );
}

/**
 * The picker's column on a page with a head: what goes over it, then the picker and anything said
 * under it, one after another.
 */
export function Controls({ above, children }: { above?: ReactNode; children?: ReactNode }) {
  return (
    <div className={styles['controls']}>
      {above}
      {children}
    </div>
  );
}
