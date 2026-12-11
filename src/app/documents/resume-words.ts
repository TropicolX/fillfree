import { LETTER, type Page } from '../../documents/pages';
import type { Profile } from '../../profiles/profile';

/** The person's name as their resume is titled, its spaces as typed tidied; none where unsaid. */
export function nameOf(profile: Profile): string | undefined {
  const name = profile.contact.fullName.trim().replace(/\s+/gu, ' ');
  return name === '' ? undefined : name;
}

/** "Plain · A4 · 2 pages": the resume's template, its paper, and how many pages it runs to. */
export function summaryOf(pages: readonly Page[]): string {
  const paper = pages[0]?.paper.width === LETTER.width ? 'Letter' : 'A4';
  const count = pages.length === 1 ? '1 page' : `${pages.length.toLocaleString()} pages`;
  return `Plain · ${paper} · ${count}`;
}

/** What the PDF is saved as: "Linnea Haverkamp resume.pdf", or "Resume.pdf" without a name. */
export function fileNameOf(profile: Profile): string {
  const name = nameOf(profile);
  return name === undefined ? 'Resume.pdf' : `${name} resume.pdf`;
}
