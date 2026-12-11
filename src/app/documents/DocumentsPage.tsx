import { useEffect, useState } from 'react';
import { pagesOf, type Page } from '../../documents/pages';
import { pdfOf } from '../../documents/pdf';
import { plain, type Faces } from '../../documents/plain';
import { Failure } from '../../errors/Failure';
import { ERRORS, withCode } from '../../errors/errors';
import type { Profile } from '../../profiles/profile';
import { Highlighter } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { Loading, Skeleton } from '../../ui/components/Skeleton';
import { EmptyState } from '../../ui/components/States';
import { showToast, Toasts } from '../../ui/components/Toast';
import { hrefOf } from '../router';
import styles from './documents-page.module.css';
import { PagePreview } from './PagePreview';
import { fileNameOf, nameOf, summaryOf } from './resume-words';

/** What the Documents page reads a resume from, and saves its PDF with. */
export interface DocumentServices {
  /** The profile in use, the one forms get; null where there's none. */
  read: () => Promise<Profile | null>;
  /** The faces a resume is set in. */
  faces: () => Promise<Faces>;
  /** Hands the browser a file to save. */
  save: (name: string, bytes: Uint8Array, type: string) => void;
  /** Opens setup's resume step, for someone with no profile yet. */
  addResume: () => void;
}

/** A profile set as a resume, in its faces, page by page. */
interface Resume {
  readonly profile: Profile;
  readonly faces: Faces;
  readonly pages: readonly Page[];
}

/** Undefined while it's read; null with no profile; "unread" where it can't be read or set. */
type Shown = Resume | null | 'unread' | undefined;

/** The profile in use as Plain sets it, or null with none; the faces are read meanwhile. */
async function resumeOf({ read, faces }: Pick<DocumentServices, 'read' | 'faces'>) {
  // Without a profile the faces aren't needed, and one that can't be read changes nothing.
  const [profile, set] = await Promise.all([read(), faces().catch(() => undefined)]);
  if (profile === null) return null;
  if (set === undefined) throw new Error('The faces a resume is set in couldn’t be read.');
  const { layout, flows } = plain(profile, set);
  return { profile, faces: set, pages: pagesOf(layout, flows).pages };
}

const yet = <Highlighter size="title">yet.</Highlighter>;

/** Whether nothing's set on a page. */
const isBlank = (page: Page) => page.placed.length === 0;

/**
 * The Documents page (SPEC 4.5): the profile in use as a resume, each page as it prints, and its
 * PDF to download. It's read and set each time the page opens, so a change made on the Profiles
 * page shows here.
 */
export function DocumentsPage({ read, faces, save, addResume }: DocumentServices) {
  const [shown, setShown] = useState<Shown>();
  const [making, setMaking] = useState(false);
  useEffect(() => {
    let reading = true;
    resumeOf({ read, faces }).then(
      (resume) => {
        if (reading) setShown(resume);
      },
      () => {
        if (reading) setShown('unread');
      },
    );
    return () => {
      reading = false;
    };
  }, [read, faces]);

  const download = async ({ profile, pages }: Resume) => {
    setMaking(true);
    try {
      const name = nameOf(profile);
      const bytes = await pdfOf(pages, name === undefined ? {} : { title: name });
      const file = fileNameOf(profile);
      save(file, bytes, 'application/pdf');
      showToast({ text: `PDF made: ${file}. Look for it in your browser’s downloads.` });
    } catch {
      showToast({ text: withCode(ERRORS.resumeUnsaved) });
    } finally {
      setMaking(false);
    }
  };

  if (shown === null) {
    return (
      <EmptyState
        title={<>no resume {yet}</>}
        action={{
          label: 'add your resume',
          onPress: () => {
            addResume();
          },
        }}
      >
        set up a profile, and it shows here as a resume.
      </EmptyState>
    );
  }
  if (shown !== undefined && shown !== 'unread' && shown.pages.every(isBlank)) {
    return (
      <EmptyState
        title={<>nothing to show {yet}</>}
        action={{
          label: 'open your profile',
          onPress: () => {
            location.hash = hrefOf('profiles');
          },
        }}
      >
        add your name and what you’ve done to your profile, and your resume shows here.
      </EmptyState>
    );
  }
  const lead = (
    <p className={styles['lead']}>
      Your profile as a resume, ready to send. Change your profile and it changes here too.
    </p>
  );
  if (shown === 'unread') {
    return (
      <div className={styles['page']}>
        {lead}
        <Failure error={ERRORS.resumeUnshown} className={styles['problem']} step="documents" />
      </div>
    );
  }
  if (shown === undefined) {
    return (
      <div className={styles['page']}>
        {lead}
        <Loading label="Loading your resume">
          <div className={styles['resume']}>
            <div className={styles['bar']}>
              <div className={styles['summaryLoading']}>
                <Skeleton type="body" />
              </div>
            </div>
            <div className={`${styles['sheet'] ?? ''} ${styles['blankSheet'] ?? ''}`} />
          </div>
        </Loading>
      </div>
    );
  }
  const { pages } = shown;
  return (
    <div className={styles['page']}>
      {lead}
      <div className={styles['resume']}>
        <div className={styles['bar']}>
          <p className={styles['summary']}>{summaryOf(pages)}</p>
          <Button variant="primary" isPending={making} onPress={() => void download(shown)}>
            Download PDF
          </Button>
        </div>
        <div className={styles['sheets']}>
          {pages.map((page, at) => (
            <div key={at} className={styles['sheet']}>
              <PagePreview
                page={page}
                faces={shown.faces}
                label={`Page ${String(at + 1)} of ${String(pages.length)}`}
              />
            </div>
          ))}
        </div>
      </div>
      <Toasts />
    </div>
  );
}
