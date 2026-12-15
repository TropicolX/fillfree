import { letterPages, letterTextOf, type LetterText } from '../../documents/cover-letter';
import { pdfOf } from '../../documents/pdf';
import type { TemplateId } from '../../documents/template-ids';
import type { Profile } from '../../profiles/profile';
import { documentFaces } from '../documents/document-faces';
import { everyFaces } from '../documents/every-faces';

/** The typefaces a cover letter is set in, read the first time one is made into a file. */
const faces = documentFaces();

/**
 * A kept cover letter as the PDF its page's "Download PDF" makes: its words, by its frame and
 * paragraphs, set in `template` under `profile`'s letterhead, titled. The side panel loads this
 * only when a form beside it has a letter to attach, so its own script carries no PDF maker.
 */
export async function letterPdf(
  template: TemplateId,
  profile: Profile,
  frame: Omit<LetterText, 'paragraphs'>,
  paragraphs: readonly string[],
  title: string,
): Promise<Uint8Array> {
  const text = letterTextOf(frame, paragraphs);
  const { pages } = letterPages(template, profile, text, await everyFaces(faces));
  return pdfOf(pages, { title });
}
