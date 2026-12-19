import { lacks } from '../../documents/fonts';
import { LETTER, type Page } from '../../documents/pages';
import type { Profile } from '../../profiles/profile';
import { DOT } from '../../lib/text';
import { figure } from '../../lib/written-in';

/** The most characters the notice names before "and 3 more". */
const NAMED_AT_MOST = 8;

/** The person's name as their resume is titled, its spaces as typed tidied; none where unsaid. */
export function nameOf(profile: Profile): string | undefined {
  const name = profile.contact.fullName.trim().replace(/\s+/gu, ' ');
  return name === '' ? undefined : name;
}

/** The paper a document is set on, as it's named: "Letter", or "A4". */
export const paperNameOf = (pages: readonly Page[]): string =>
  pages[0]?.paper.width === LETTER.width ? 'Letter' : 'A4';

/** "Banner · A4 · 2 pages": the resume's template, its paper, and how many pages it runs to. */
export function summaryOf(template: string, pages: readonly Page[]): string {
  const count = pages.length === 1 ? '1 page' : `${figure(pages.length)} pages`;
  return `${template}${DOT}${paperNameOf(pages)}${DOT}${count}`;
}

/** The kinds of file a resume downloads as, by their extension: a PDF, and a Word file. */
export type FileKind = 'pdf' | 'docx';

/**
 * What a resume's file is saved as: "Linnea Haverkamp resume.pdf", or "Resume.pdf" without a name,
 * and the same with ".docx" for its Word file.
 */
export function fileNameOf(profile: Profile, kind: FileKind): string {
  const name = nameOf(profile);
  return name === undefined ? `Resume.${kind}` : `${name} resume.${kind}`;
}

/** The characters set on `pages` that their typeface lacks, each once, in the order they're set. */
export function lackingIn(pages: readonly Page[]): string[] {
  const missing = new Set<string>();
  for (const { placed } of pages) {
    for (const item of placed) {
      if (item.kind !== 'text') continue;
      for (const character of lacks(item.run.face, item.text)) missing.add(character);
    }
  }
  return [...missing];
}

/** Where a document's words are changed: a letter's own, and its letterhead's in the profile. */
const CHANGED_IN = { resume: 'in your profile', letter: 'in your letter or your profile' } as const;

/**
 * What the notice says of characters the typeface lacks, each of which the PDF prints as Inter's
 * mark for a missing glyph: "Some characters print as black bars", and "This resume’s font
 * doesn’t have ★ ✓. Change them in your profile."; a letter's, in the letter or the profile.
 */
export function lackingWords(
  missing: readonly string[],
  of: keyof typeof CHANGED_IN = 'resume',
): { title: string; text: string } {
  const named = missing.slice(0, NAMED_AT_MOST).join(' ');
  const more = missing.length - NAMED_AT_MOST;
  const listed = more > 0 ? `${named} and ${figure(more)} more` : named;
  const one = missing.length === 1;
  return {
    title: one ? 'A character prints as a black bar' : 'Some characters print as black bars',
    text: `This ${of}’s font doesn’t have ${listed}. Change ${one ? 'it' : 'them'} ${CHANGED_IN[of]}.`,
  };
}
