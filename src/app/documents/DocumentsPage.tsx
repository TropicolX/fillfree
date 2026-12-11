import { useEffect, useRef, useState } from 'react';
import { pagesOf, type Page } from '../../documents/pages';
import { pdfOf } from '../../documents/pdf';
import { plain, type Faces } from '../../documents/plain';
import { Failure } from '../../errors/Failure';
import { ERRORS, withCode } from '../../errors/errors';
import type { Profile } from '../../profiles/profile';
import { Highlighter } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { Notice } from '../../ui/components/OneForYou';
import { Select } from '../../ui/components/Select';
import { Loading, Skeleton } from '../../ui/components/Skeleton';
import { EmptyState } from '../../ui/components/States';
import { showToast, Toasts } from '../../ui/components/Toast';
import type { ProfileName } from '../profile/changes';
import styles from './documents-page.module.css';
import { PagePreview } from './PagePreview';
import { fileNameOf, lackingIn, lackingWords, nameOf, summaryOf } from './resume-words';

/** What the Documents page reads a resume from, and saves its PDF with. */
export interface DocumentServices {
  /** The profile in use, the one forms get; null where there's none. */
  read: () => Promise<Profile | null>;
  /** Every profile's id and name, in the order they were made. */
  list: () => Promise<readonly ProfileName[]>;
  /** A profile; null where it's gone. */
  open: (profileId: string) => Promise<Profile | null>;
  /** The faces a resume is set in. */
  faces: () => Promise<Faces>;
  /** Hands the browser a file to save. */
  save: (name: string, bytes: Uint8Array, type: string) => void;
  /** Opens setup's resume step, for someone with no profile yet. */
  addResume: () => void;
  /** Opens the Profiles page showing a profile. */
  openProfile: (profileId: string) => void;
}

/** A profile set as a resume, in its faces, page by page, with the characters they lack. */
interface Resume {
  readonly profile: Profile;
  readonly faces: Faces;
  readonly pages: readonly Page[];
  readonly missing: readonly string[];
}

/** Undefined while it's read; null with no profile; "unread" where it can't be read or set. */
type Shown = Resume | null | 'unread' | undefined;

/** Every profile, and the one forms get. */
interface Listed {
  readonly names: readonly ProfileName[];
  readonly inUse: string;
}

/** `profile` as Plain sets it in `faces`. */
function resumeOf(profile: Profile, faces: Faces): Resume {
  const { layout, flows } = plain(profile, faces);
  const { pages } = pagesOf(layout, flows);
  return { profile, faces, pages, missing: lackingIn(pages) };
}

/** The profile in use as a resume, and every profile; null with none. */
async function opening({ read, list, faces }: Pick<DocumentServices, 'read' | 'list' | 'faces'>) {
  // Without a profile the faces aren't needed, and one that can't be read changes nothing.
  const [profile, names, set] = await Promise.all([read(), list(), faces().catch(() => undefined)]);
  if (profile === null) return null;
  if (set === undefined) throw new Error('The faces a resume is set in couldn’t be read.');
  return { resume: resumeOf(profile, set), listed: { names, inUse: profile.id } };
}

const yet = <Highlighter size="title">yet.</Highlighter>;

/** Whether nothing's set on a page. */
const isBlank = (page: Page) => page.placed.length === 0;

/**
 * The Documents page (SPEC 4.5): the profile in use as a resume, each page as it prints, and its
 * PDF to download. It's read and set each time the page opens, so a change made on the Profiles
 * page shows here. With more than one profile, a select shows another, which changes nothing
 * about the one forms get. Characters the typeface lacks are named over the pages.
 */
export function DocumentsPage({
  read,
  list,
  open,
  faces,
  save,
  addResume,
  openProfile,
}: DocumentServices) {
  const [shown, setShown] = useState<Shown>();
  const [listed, setListed] = useState<Listed>();
  const [making, setMaking] = useState(false);
  /** The profile last chosen in the select: one chosen before it and read after isn't shown. */
  const chosen = useRef<string>(undefined);
  useEffect(() => {
    let reading = true;
    opening({ read, list, faces }).then(
      (opened) => {
        if (!reading) return;
        chosen.current = opened?.resume.profile.id;
        setShown(opened?.resume ?? null);
        setListed(opened?.listed);
      },
      () => {
        if (reading) setShown('unread');
      },
    );
    return () => {
      reading = false;
    };
  }, [read, list, faces]);

  const choose = async (from: Resume, profileId: string) => {
    chosen.current = profileId;
    const opened = await open(profileId).catch(() => null);
    if (chosen.current !== profileId) return;
    if (opened === null) {
      chosen.current = from.profile.id;
      showToast({ text: withCode(ERRORS.resumeUnopened) });
      return;
    }
    setShown(resumeOf(opened, from.faces));
  };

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
  const { profile, pages, missing } = shown;
  const lacking = missing.length > 0 ? lackingWords(missing) : undefined;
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
          if (typeof key === 'string' && key !== profile.id) void choose(shown, key);
        }}
      />
    </div>
  );
  if (pages.every(isBlank)) {
    return (
      <div className={styles['page']}>
        {lead}
        {select}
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
        <Toasts />
      </div>
    );
  }
  return (
    <div className={styles['page']}>
      {lead}
      {select}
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
