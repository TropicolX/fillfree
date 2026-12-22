import { useMemo } from 'react';
import { letterPages, letterTextOf } from '../../documents/cover-letter';
import type { Page } from '../../documents/pages';
import type { SetResume } from '../../documents/plain';
import type { TemplateId } from '../../documents/template-ids';
import type { FacesByTypeface } from '../../documents/templates';
import { Failure } from '../../errors/Failure';
import { ERRORS } from '../../errors/errors';
import { logger } from '../../lib/logger';
import type { Profile } from '../../profiles/profile';
import { Notice } from '../../ui/components/OneForYou';
import styles from './documents-page.module.css';
import type { Words } from './LetterEditor';
import { letterFileNameOf, letterTitleOf } from './letter-words';
import { Sheets } from './Printed';
import { lackingIn, lackingWords, nameOf } from './resume-words';
import type { Downloadable } from './use-downloads';

/*
 * A job's cover letter as it prints, under it on its page: set in the template their resume is
 * in, its header the letterhead, once it has words; until then, it says so. The template is chosen
 * on the resume; the letter follows it. Its head says how it's set and downloads it (DESIGN 7, "A
 * thing's head").
 */

/** A letter set in a template: what's set, its pages, the faces and the characters they lack. */
export interface SetLetter {
  readonly letter: SetResume;
  readonly faces: FacesByTypeface;
  readonly pages: readonly Page[];
  readonly missing: readonly string[];
}

/** What's said where a letter's PDF or Word file can't be made. */
const FAILURES = { pdf: ERRORS.letterUnsaved, docx: ERRORS.letterWordUnsaved } as const;

/**
 * The letter set in its template from its words as they are on the page; none where its faces
 * can't be read or it can't be set.
 */
export function useLetterSet(
  profile: Profile | undefined,
  words: Words | undefined,
  template: TemplateId | undefined,
  faces: FacesByTypeface | undefined,
): SetLetter | undefined {
  return useMemo(() => {
    if (profile === undefined || words === undefined || template === undefined) return undefined;
    if (faces === undefined) return undefined;
    try {
      const { set: letter, pages } = letterPages(
        template,
        profile,
        letterTextOf(words.frame, words.words),
        faces,
      );
      return { letter, pages, faces, missing: lackingIn(pages) };
    } catch (error) {
      logger.error('Documents: a cover letter couldn’t be set to print', error);
      return undefined;
    }
  }, [template, profile, words, faces]);
}

/** The letter's PDF and Word file, named for them and the employer. */
export function letterFile(
  set: SetLetter,
  profile: Profile,
  employer: string,
  save: Downloadable['save'],
): Downloadable {
  const title = letterTitleOf(nameOf(profile), employer);
  return {
    set: set.letter,
    pages: set.pages,
    faces: set.faces,
    title,
    fileName: (kind) => letterFileNameOf(title, kind),
    failures: FAILURES,
    save,
  };
}

export function LetterSheet({ set, count }: { set: SetLetter | undefined; count: number }) {
  const lacking =
    set !== undefined && set.missing.length > 0 ? lackingWords(set.missing, 'letter') : undefined;
  return (
    <section className={styles['resume']} aria-labelledby="this-jobs-letter">
      <h2 id="this-jobs-letter" className={styles['heading']}>
        This job’s cover letter
      </h2>
      {set === undefined ? (
        <Failure error={ERRORS.letterUnset} className={styles['problem']} step="documents" />
      ) : (
        <>
          {lacking !== undefined && <Notice title={lacking.title}>{lacking.text}</Notice>}
          {count === 0 ? (
            // A letter with no words is still to write, as the panel holds it back from a form;
            // its page would be its greeting run into its sign-off, and it's above as it's written.
            <p className={styles['held']}>
              Once it has words, it shows here as it prints, ready to download.
            </p>
          ) : (
            <Sheets pages={set.pages} faces={set.faces} />
          )}
        </>
      )}
    </section>
  );
}
