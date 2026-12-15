import type { LetterText } from '../../documents/cover-letter';
import type { TemplateId } from '../../documents/template-ids';
import type { Answers, FileToAttach } from '../../engine/plan';
import { toBase64 } from '../../files/kept-file';
import type { Found } from '../../letters/kept-letters';
import type { Profile } from '../../profiles/profile';
import { hasWords, letterFileNameOf, letterTitleOf, wordCountOf } from '../documents/letter-words';
import { nameOf } from '../documents/resume-words';

/**
 * Their cover letter for the job at a form's address, kept for the profile in use, as the file
 * "Fill it" attaches (DESIGN 7, "Their cover letter at Fill it"): the PDF "Download PDF" makes on
 * the job's letter page, set in their resume's template and named for them and the employer. The
 * job is the one the panel knows for the address, as the fit in its heading finds it (`fitHere`).
 * None where no job is known there, no letter is kept for it, or the one kept has no words yet.
 * A letter is made into its file once as it stands: looked at again unchanged, it's the same file.
 */
export function letterHere({
  recordAt,
  stampAt,
  letterOf,
  template,
  pdf,
}: {
  /** The tracker's record of the application at an address, which names its job where it knows. */
  recordAt: (address: string) => Promise<{ jobId?: string } | undefined>;
  /** The stamp of a job's posting as it's kept, where it is. */
  stampAt: (jobId: string) => Promise<string | undefined>;
  /** The letter kept for a job and a profile, and whether either changed since (`KeptLetters.of`). */
  letterOf: (jobId: string, profile: Profile, stamp: string) => Promise<Found | undefined>;
  /** The template their resume is set in, which the letter follows. */
  template: () => Promise<TemplateId>;
  /** A letter, by its frame and paragraphs, set in a template for a profile, as its PDF. */
  pdf: (
    template: TemplateId,
    profile: Profile,
    frame: Omit<LetterText, 'paragraphs'>,
    paragraphs: readonly string[],
    title: string,
  ) => Promise<Uint8Array>;
}): (address: string, profile: Profile) => Promise<Answers['coverLetter']> {
  let made: { key: string; file: FileToAttach } | undefined;
  return async (address, profile) => {
    const jobId = (await recordAt(address))?.jobId;
    if (jobId === undefined) return undefined;
    const stamp = await stampAt(jobId);
    // With no posting kept to compare, only the profile can say it changed.
    const found = await letterOf(jobId, profile, stamp ?? '');
    if (found === undefined || !hasWords(found.letter)) return undefined;
    const { letter } = found;
    const changed = stamp === undefined ? letter.profile !== profile.updatedAt : found.changed;
    const words = letter.paragraphs.map((paragraph) => paragraph.words);
    const chosen = await template();
    const title = letterTitleOf(nameOf(profile), letter.job.company);
    const key = JSON.stringify([chosen, title, profile.id, profile.updatedAt, letter.frame, words]);
    if (made?.key !== key) {
      const bytes = await pdf(chosen, profile, letter.frame, words, title);
      const file = {
        name: letterFileNameOf(title, 'pdf'),
        type: 'application/pdf',
        data: toBase64(bytes),
      };
      made = { key, file };
    }
    return { file: made.file, words: wordCountOf(words), changed };
  };
}
