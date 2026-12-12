import { useMemo } from 'react';
import { setLetter, type LetterText } from '../../documents/cover-letter';
import { pagesOf, type Page } from '../../documents/pages';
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
 * in, its header the letterhead, with its line, "Download PDF" and "Download Word". The template
 * is chosen on the resume; the letter follows it.
 */

/** A letter set in a template: what's set, its pages, the faces and the characters they lack. */
interface SetPages {
  readonly letter: SetResume;
  readonly faces: FacesByTypeface;
  readonly pages: readonly Page[];
  readonly missing: readonly string[];
}

/** A letter's words in the order it reads, as a template sets them. */
const textOf = ({ frame, words }: Words): LetterText => ({
  date: frame.date,
  to: frame.to,
  greeting: frame.greeting,
  paragraphs: words,
  signOff: frame.signOff,
  name: frame.name,
});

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
      const letter = setLetter(template, profile, textOf(words), faces);
      const { pages } = pagesOf(letter.layout, letter.flows);
      return { letter, pages, faces, missing: lackingIn(pages) };
    } catch (error) {
      logger.error('Documents: a cover letter couldn’t be set to print', error);
      return undefined;
    }
  }, [template, profile, words, faces]);

  const name = nameOf(profile);
  const title = letterTitleOf(name, employer);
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
            summary={letterSummaryOf(TEMPLATES[template].name, set.pages, wordCountOf(words.words))}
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
