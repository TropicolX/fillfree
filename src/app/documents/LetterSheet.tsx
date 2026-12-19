import { useMemo } from 'react';
import { letterPages, letterTextOf } from '../../documents/cover-letter';
import type { Page } from '../../documents/pages';
import type { SetResume } from '../../documents/plain';
import type { TemplateId } from '../../documents/template-ids';
import { TEMPLATES, type FacesByTypeface } from '../../documents/templates';
import { Failure } from '../../errors/Failure';
import { ERRORS } from '../../errors/errors';
import { logger } from '../../lib/logger';
import type { Profile } from '../../profiles/profile';
import { Notice } from '../../ui/components/OneForYou';
import styles from './documents-page.module.css';
import type { Words } from './LetterEditor';
import { letterFileNameOf, letterSummaryOf, letterTitleOf, wordCountOf } from './letter-words';
import { Printed } from './Printed';
import { lackingIn, lackingWords, nameOf } from './resume-words';

/*
 * A job's cover letter as it prints, under it on its page: set in the template their resume is
 * in, its header the letterhead, with its line, "Download PDF" and "Download Word", once it has
 * words; until then, the line says so. The template is chosen on the resume; the letter follows
 * it.
 */

/** A letter set in a template: what's set, its pages, the faces and the characters they lack. */
interface SetPages {
  readonly letter: SetResume;
  readonly faces: FacesByTypeface;
  readonly pages: readonly Page[];
  readonly missing: readonly string[];
}

/** What's said where a letter's PDF or Word file can't be made. */
const FAILURES = { pdf: ERRORS.letterUnsaved, docx: ERRORS.letterWordUnsaved } as const;

export function LetterSheet({
  profile,
  employer,
  words,
  template,
  faces,
  save,
}: {
  /** Whose letter it is: their name and contact details head it. */
  profile: Profile;
  /** Who it's to, as its files are named. */
  employer: string;
  /** The letter's words as they are on the page. */
  words: Words;
  template: TemplateId;
  /** None where they can't be read, and it can't be set. */
  faces: FacesByTypeface | undefined;
  save: (name: string, bytes: Uint8Array, type: string) => void;
}) {
  const set = useMemo((): SetPages | undefined => {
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

  const name = nameOf(profile);
  const title = letterTitleOf(name, employer);
  const count = wordCountOf(words.words);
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
          <Printed
            set={set.letter}
            pages={set.pages}
            faces={set.faces}
            summary={letterSummaryOf(TEMPLATES[template].name, set.pages, count)}
            // A letter with no words is still to write, as the panel holds it back from a form; its
            // page would be its greeting run into its sign-off, and it's above as it's written.
            held={
              count === 0
                ? 'Once it has words, it shows here as it prints, ready to download.'
                : undefined
            }
            title={title}
            fileName={(kind) => letterFileNameOf(title, kind)}
            failures={FAILURES}
            save={save}
          />
        </>
      )}
    </section>
  );
}
