import { useEffect, useMemo, useState } from 'react';
import { docxOf } from '../../documents/docx';
import { pagesOf, paperFor, type Page } from '../../documents/pages';
import { pdfOf } from '../../documents/pdf';
import type { SetResume } from '../../documents/plain';
import { TEMPLATE_IDS, type TemplateId } from '../../documents/template-ids';
import { TEMPLATES, type FacesByTypeface } from '../../documents/templates';
import { Failure } from '../../errors/Failure';
import { ERRORS, withCode } from '../../errors/errors';
import type { Profile } from '../../profiles/profile';
import { Highlighter } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { Notice } from '../../ui/components/OneForYou';
import { EmptyState } from '../../ui/components/States';
import { showToast } from '../../ui/components/Toast';
import styles from './documents-page.module.css';
import { PagePreview } from './PagePreview';
import {
  fileNameOf,
  lackingIn,
  lackingWords,
  nameOf,
  summaryOf,
  type FileKind,
} from './resume-words';
import { TemplatePicker } from './TemplatePicker';

/**
 * A profile set in a template: its blocks, for a Word file, its pages, and the characters its
 * faces lack.
 */
interface SetPages {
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
  } catch {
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

const yet = <Highlighter size="title">yet.</Highlighter>;

/** Each file a resume downloads as: its type, what the toast calls it, and why it can fail. */
const FILES = {
  pdf: { type: 'application/pdf', called: 'PDF', failure: ERRORS.resumeUnsaved },
  docx: {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    called: 'Word file',
    failure: ERRORS.resumeWordUnsaved,
  },
} as const;

/** Whether nothing's set on a page. */
const isBlank = (page: Page) => page.placed.length === 0;

interface ResumeViewProps {
  readonly profile: Profile;
  /** Every typeface's faces, each template set in its own. */
  readonly faces: FacesByTypeface;
  /** The template it's set in. */
  readonly template: TemplateId;
  readonly onTemplate: (template: TemplateId) => void;
  readonly save: (name: string, bytes: Uint8Array, type: string) => void;
  readonly openProfile: (profileId: string) => void;
}

/**
 * A profile as a resume in the template chosen: the picker, the characters its faces lack, a line
 * naming it with "Download PDF" and "Download Word" beside it, and its pages. With nothing to set,
 * a way to the profile instead.
 */
export function ResumeView({
  profile,
  faces,
  template,
  onTemplate,
  save,
  openProfile,
}: ResumeViewProps) {
  const setIn = useMemo(() => setsOf(profile, faces), [profile, faces]);
  const firsts = useFirsts(setIn);
  // Each file being made, so either button stays pending until its own file is.
  const [making, setMaking] = useState<ReadonlySet<FileKind>>(new Set());
  const set = setOrNot(setIn, template);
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
      <>
        {picker()}
        <Failure error={ERRORS.resumeUnshown} className={styles['problem']} step="documents" />
      </>
    );
  }
  const { resume, pages, missing } = set;

  const download = async (kind: FileKind) => {
    setMaking((was) => new Set([...was, kind]));
    const { type, called, failure } = FILES[kind];
    try {
      const name = nameOf(profile);
      const title = name === undefined ? {} : { title: name };
      const bytes = kind === 'pdf' ? await pdfOf(pages, title) : await docxOf(resume, faces, title);
      const file = fileNameOf(profile, kind);
      save(file, bytes, type);
      showToast({ text: `${called} made: ${file}. Look for it in your browser’s downloads.` });
    } catch {
      showToast({ text: withCode(failure) });
    } finally {
      setMaking((was) => new Set([...was].filter((each) => each !== kind)));
    }
  };

  if (pages.every(isBlank)) {
    return (
      <EmptyState
        title={<>nothing to show {yet}</>}
        action={{
          label: 'open your profile',
          onPress: () => {
            openProfile(profile.id);
          },
        }}
      >
        add your name and what you’ve done to your profile, and your resume shows here.
      </EmptyState>
    );
  }
  const lacking = missing.length > 0 ? lackingWords(missing) : undefined;
  return (
    <>
      {picker(pages[0])}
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
      <div className={styles['resume']}>
        <div className={styles['bar']}>
          <p className={styles['summary']}>{summaryOf(TEMPLATES[template].name, pages)}</p>
          <div className={styles['downloads']}>
            <Button
              variant="primary"
              isPending={making.has('pdf')}
              onPress={() => void download('pdf')}
            >
              Download PDF
            </Button>
            <Button
              variant="secondary"
              isPending={making.has('docx')}
              onPress={() => void download('docx')}
            >
              Download Word
            </Button>
          </div>
        </div>
        <div className={styles['sheets']}>
          {pages.map((page, at) => (
            <div key={at} className={styles['sheet']}>
              <PagePreview
                page={page}
                faces={faces}
                label={`Page ${String(at + 1)} of ${String(pages.length)}`}
              />
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
