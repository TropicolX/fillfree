import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { pagesOf, paperFor, type Page } from '../../documents/pages';
import type { SetResume } from '../../documents/plain';
import { TEMPLATE_IDS, type TemplateId } from '../../documents/template-ids';
import { TEMPLATES, type FacesByTypeface } from '../../documents/templates';
import { Failure } from '../../errors/Failure';
import { ERRORS } from '../../errors/errors';
import { logger } from '../../lib/logger';
import type { Profile } from '../../profiles/profile';
import { Highlighter } from '../../ui/components/Brand';
import { Notice } from '../../ui/components/OneForYou';
import { EmptyState } from '../../ui/components/States';
import styles from './documents-page.module.css';
import { Printed, Sheets } from './Printed';
import { fileNameOf, lackingIn, lackingWords, nameOf, summaryOf } from './resume-words';
import { TemplatePicker } from './TemplatePicker';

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
function useFirsts(setIn: SetIn): Partial<Record<TemplateId, Page>> {
  const [firsts, setFirsts] = useState<{
    readonly of: SetIn;
    readonly pages: Partial<Record<TemplateId, Page>>;
  }>({ of: setIn, pages: {} });
  useEffect(() => {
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
 * again is shown at once.
 */
export function useResumeSet(
  profile: Profile,
  faces: FacesByTypeface,
  template: TemplateId,
): ResumeSet {
  const setIn = useMemo(() => setsOf(profile, faces), [profile, faces]);
  const firsts = useFirsts(setIn);
  return { set: setOrNot(setIn, template), firsts };
}

const yet = <Highlighter size="title">yet.</Highlighter>;

/** What's said where a resume's PDF or Word file can't be made. */
export const FAILURES = { pdf: ERRORS.resumeUnsaved, docx: ERRORS.resumeWordUnsaved } as const;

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
  readonly save: (name: string, bytes: Uint8Array, type: string) => void;
  readonly openProfile: (profileId: string) => void;
  /**
   * Under a page head that says how many pages it runs to and has its downloads, and that is the
   * empty state where nothing's set: only the picker, what the faces lack, and the pages, the
   * picker in a column of its own and the pages in another.
   */
  readonly headed?: boolean;
  /**
   * What goes over the picker in its column: where it's headed, the profile and its jobs; on a
   * job's page, what's chosen for the job's resume.
   */
  readonly above?: ReactNode;
  /** Where it isn't headed, what names the pages, over them in their own column. */
  readonly title?: string;
  /**
   * Whether its pages took others' place at a press, another template or profile chosen: they
   * fade in where the others were. Still as the page opens.
   */
  readonly swapped?: boolean;
}

/**
 * A profile as a resume in the template chosen: the picker, the characters its faces lack, a line
 * naming it with "Download PDF" and "Download Word" beside it, and its pages. With nothing to set,
 * a way to the profile instead. The picker and what goes over it make one column and the pages
 * another, which sit beside each other on a wide page: under a page head, the pages alone; on a
 * job's page, under their title, with the line and its downloads over them.
 */
export function ResumeView({
  profile,
  faces,
  template,
  typeset: { set, firsts },
  onTemplate,
  save,
  openProfile,
  headed = false,
  above,
  title,
  swapped = false,
}: ResumeViewProps) {
  const titled = useId();
  const made = (shown: ReactNode) => (
    <section className={styles['resume']} aria-labelledby={titled}>
      <h2 id={titled} className={styles['heading']}>
        {title}
      </h2>
      {shown}
    </section>
  );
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
    const failed = (
      <Failure error={ERRORS.resumeUnshown} className={styles['problem']} step="documents" />
    );
    if (!headed) {
      return (
        <>
          <Controls above={above}>{picker()}</Controls>
          {made(failed)}
        </>
      );
    }
    return (
      <Controls above={above}>
        {picker()}
        {failed}
      </Controls>
    );
  }
  const { resume, pages, missing } = set;

  if (pages.every(isBlank)) {
    if (headed) return above === undefined ? null : <Controls above={above} />;
    // No picker, as there's nothing to set in one: what's over it, then the way to the profile.
    return (
      <>
        {above}
        {made(
          <EmptyState
            title={<>nothing to show {yet}</>}
            action={{
              label: 'Open your profile',
              onPress: () => {
                openProfile(profile.id);
              },
            }}
          >
            Add your name and what you’ve done to your profile, and your resume shows here.
          </EmptyState>,
        )}
      </>
    );
  }
  const lacking = missing.length > 0 ? lackingWords(missing) : undefined;
  const notice = lacking !== undefined && (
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
  );
  if (headed) {
    return (
      <>
        <Controls above={above}>{picker(pages[0])}</Controls>
        <div className={styles['pages']} data-swapped={swapped ? '' : undefined}>
          {notice}
          <Sheets key={`${profile.id} ${template}`} pages={pages} faces={faces} />
        </div>
      </>
    );
  }
  return (
    <>
      <Controls above={above}>{picker(pages[0])}</Controls>
      {made(
        <>
          {notice}
          <Printed
            set={resume}
            pages={pages}
            faces={faces}
            summary={summaryOf(TEMPLATES[template].name, pages)}
            title={nameOf(profile)}
            fileName={(kind) => fileNameOf(profile, kind)}
            failures={FAILURES}
            save={save}
            showing={`${profile.id} ${template}`}
            swapped={swapped}
          />
        </>,
      )}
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
